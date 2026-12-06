use serde_json::{json, Value};
use std::io::{Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, MockRuntime, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::{Listener, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use zhoneypot_lib::commands::daemon::WATCHER_COUNT;
use zhoneypot_lib::config::AppPaths;

type Win = WebviewWindow<MockRuntime>;

fn call(w: &Win, cmd: &str, args: Value) -> Result<Value, String> {
    let res = get_ipc_response(
        w,
        InvokeRequest {
            cmd: cmd.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: "tauri://localhost".parse().unwrap(),
            body: InvokeBody::Json(args),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    );
    match res {
        Ok(body) => Ok(body.deserialize::<Value>().unwrap()),
        Err(e) => Err(e.as_str().map(str::to_string).unwrap_or_else(|| e.to_string())),
    }
}

fn ok(w: &Win, cmd: &str, args: Value) -> Value {
    call(w, cmd, args).unwrap_or_else(|e| panic!("{cmd} failed: {e}"))
}

fn wait_for(what: &str, secs: u64, mut cond: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(secs);
    while Instant::now() < deadline {
        if cond() {
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    panic!("timed out after {secs}s waiting for: {what}");
}

fn alerts_for(w: &Win, token_id: &str) -> Vec<Value> {
    ok(w, "alerts_list", json!({ "limit": 500 }))
        .as_array()
        .unwrap()
        .iter()
        .filter(|a| a["token_id"] == token_id)
        .cloned()
        .collect()
}

fn has_alert(w: &Win, token_id: &str, kind: &str) -> bool {
    alerts_for(w, token_id).iter().any(|a| a["event_kind"] == kind && a["is_test"] == false)
}

fn spawn_webhook_sink() -> (String, Arc<Mutex<Vec<String>>>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/hook", listener.local_addr().unwrap());
    let bodies = Arc::new(Mutex::new(Vec::new()));
    let sink = bodies.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut s) = stream else { continue };
            let mut buf = Vec::new();
            let mut chunk = [0u8; 4096];
            loop {
                let n = s.read(&mut chunk).unwrap_or(0);
                if n == 0 {
                    break;
                }
                buf.extend_from_slice(&chunk[..n]);
                let text = String::from_utf8_lossy(&buf);
                if let Some(head_end) = text.find("\r\n\r\n") {
                    let len = text[..head_end]
                        .lines()
                        .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap_or(0)))
                        .unwrap_or(0);
                    if buf.len() >= head_end + 4 + len {
                        sink.lock().unwrap().push(text[head_end + 4..].to_string());
                        break;
                    }
                }
            }
            let _ = s.write_all(b"HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        }
    });
    (url, bodies)
}

fn spec(kind: &str, path: &str, name: &str) -> Value {
    json!({ "spec": { "kind": kind, "path": path, "display_name": name, "metadata": {}, "severity": "critical", "callback_url": null } })
}

#[test]
fn backend_end_to_end() {
    let root = std::env::temp_dir().join(format!("zhp-e2e-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let home = root.join("home");
    std::fs::create_dir_all(&home).unwrap();
    std::env::set_var("HOME", &home);
    let h = |rel: &str| home.join(rel);
    let hs = |rel: &str| home.join(rel).display().to_string();

    let db = tauri::async_runtime::block_on(zhoneypot_lib::storage::open(&root.join("zhoneypot.db"))).unwrap();
    let app = mock_builder()
        .invoke_handler(zhoneypot_lib::handler())
        .build(mock_context(noop_assets()))
        .unwrap();
    app.manage(db.clone());
    let w = WebviewWindowBuilder::new(&app, "main", WebviewUrl::default()).build().unwrap();

    let emitted = Arc::new(Mutex::new(Vec::<Value>::new()));
    let sink = emitted.clone();
    app.listen("alert::new", move |e| sink.lock().unwrap().push(serde_json::from_str(e.payload()).unwrap()));

    let paths = AppPaths {
        db: root.join("zhoneypot.db"),
        logs: root.join("logs"),
        config: root.join("config.toml"),
        alert_jsonl: root.join("alerts.jsonl"),
        selftest: root.join("selftest"),
        plugins: root.join("plugins"),
    };
    tauri::async_runtime::block_on(zhoneypot_lib::daemon::start(app.handle().clone(), db.clone(), paths));
    assert_eq!(ok(&w, "daemon_status", json!({}))["running"], true);

    let (hook_url, hook_bodies) = spawn_webhook_sink();
    let mut settings = ok(&w, "settings_get", json!({}));
    settings["notifications"]["desktop_enabled"] = json!(false);
    settings["notifications"]["webhook_url"] = json!(format!("  {hook_url}  "));
    ok(&w, "settings_set", json!({ "settings": settings }));
    assert_eq!(ok(&w, "settings_get", json!({}))["notifications"]["webhook_url"], json!(hook_url), "webhook URL is trimmed");
    let mut bad = settings.clone();
    bad["notifications"]["webhook_url"] = json!("not a url");
    assert!(call(&w, "settings_set", json!({ "settings": bad })).unwrap_err().contains("isn't a web address"));

    let check = ok(&w, "tokens_check_path", json!({ "path": "~/.aws/credentials" }));
    assert_eq!(check["path"], json!(hs(".aws/credentials")));
    assert_eq!((check["absolute"].clone(), check["exists"].clone(), check["writable"].clone()), (json!(true), json!(false), json!(true)));

    let aws = ok(&w, "tokens_create", spec("aws_credentials", "~/.aws/credentials", "AWS test"));
    let aws_id = aws["id"].as_str().unwrap().to_string();
    let aws_file = h(".aws/credentials");
    assert!(std::fs::read_to_string(&aws_file).unwrap().contains("aws_access_key_id = AKIA"));
    assert_eq!(std::fs::metadata(&aws_file).unwrap().permissions().mode() & 0o777, 0o600);
    assert_eq!(aws["created_dirs"], json!([hs(".aws")]));

    assert!(call(&w, "tokens_create", spec("aws_credentials", "~/.aws/credentials", "dup")).unwrap_err().contains("already watches"));
    std::fs::create_dir_all(h(".ssh")).unwrap();
    std::fs::write(h(".ssh/id_rsa"), "MY REAL KEY").unwrap();
    assert!(call(&w, "tokens_create", spec("ssh_keypair", "~/.ssh/id_rsa", "x")).unwrap_err().contains("never overwrites"));
    assert_eq!(std::fs::read_to_string(h(".ssh/id_rsa")).unwrap(), "MY REAL KEY", "a real file must survive");
    assert!(call(&w, "tokens_create", spec("dotenv", "relative/.env", "x")).unwrap_err().contains("full path"));
    assert!(call(&w, "tokens_create", spec("dotenv", "/root/zhp-should-fail/.env", "x")).unwrap_err().contains("permission"));

    wait_for("watcher armed on the AWS token", 8, || WATCHER_COUNT.load(Ordering::Relaxed) == 1);
    std::thread::sleep(Duration::from_millis(600));
    let _ = std::fs::read_to_string(&aws_file).unwrap();
    wait_for("read alert for AWS token", 10, || has_alert(&w, &aws_id, "read"));
    wait_for("alert::new event", 5, || emitted.lock().unwrap().iter().any(|a| a["token_id"] == aws_id.as_str()));
    wait_for("webhook delivery", 8, || hook_bodies.lock().unwrap().iter().any(|b| b.contains("AWS test") && b.contains(".aws/credentials")));
    wait_for("JSONL mirror", 5, || std::fs::read_to_string(root.join("alerts.jsonl")).map(|s| s.contains(&aws_id)).unwrap_or(false));

    std::thread::sleep(Duration::from_millis(400));
    let _ = std::fs::read_to_string(&aws_file).unwrap();
    std::thread::sleep(Duration::from_millis(1500));
    let reads = alerts_for(&w, &aws_id).iter().filter(|a| a["event_kind"] == "read").count();
    assert_eq!(reads, 1, "a repeat read inside 30 s is folded into the first alert");

    let test_alert = ok(&w, "tokens_test_trigger", json!({ "id": aws_id }));
    assert_eq!(test_alert["is_test"], true);
    wait_for("test alert event", 5, || emitted.lock().unwrap().iter().any(|a| a["id"] == test_alert["id"]));
    let counts = ok(&w, "alerts_counts", json!({}));
    assert_eq!(counts["unreviewed"], 1, "test alerts never need review");
    let chain = ok(&w, "alerts_verify_chain", json!({}));
    assert_eq!(chain["ok"], true);
    assert_eq!(chain["length"], counts["total"]);

    let read_alert = alerts_for(&w, &aws_id).into_iter().find(|a| a["event_kind"] == "read").unwrap();
    ok(&w, "alerts_acknowledge", json!({ "id": read_alert["id"], "note": "it was me" }));
    let fetched = ok(&w, "alerts_get", json!({ "id": read_alert["id"] }));
    assert_eq!((fetched["acknowledged"].clone(), fetched["note"].clone()), (json!(true), json!("it was me")));
    assert_eq!(ok(&w, "alerts_counts", json!({}))["unreviewed"], 0);

    let repo = ok(&w, "tokens_create", json!({ "spec": { "kind": "git_repo", "path": "~/projects/internal-tools", "display_name": null, "metadata": {}, "severity": "warn", "callback_url": null } }));
    let repo_id = repo["id"].as_str().unwrap().to_string();
    assert!(h("projects/internal-tools/.git").is_dir());
    assert!(h("projects/internal-tools/deploy.sh").is_file());
    assert_eq!(repo["created_dirs"], json!([hs("projects")]));
    wait_for("watcher armed on the repo", 8, || WATCHER_COUNT.load(Ordering::Relaxed) == 2);
    std::thread::sleep(Duration::from_millis(2500));
    assert!(!has_alert(&w, &repo_id, "read"), "arming the watch must not raise an alert by itself");
    let _ = std::fs::read_to_string(h("projects/internal-tools/deploy.sh")).unwrap();
    wait_for("read alert from a file inside the repo", 10, || has_alert(&w, &repo_id, "read"));
    wait_for("webhook names the file inside the repo", 8, || hook_bodies.lock().unwrap().iter().any(|b| b.contains("deploy.sh in git repo")));

    let templates = ok(&w, "templates_list", json!({}));
    let dev = templates.as_array().unwrap().iter().find(|t| t["id"] == "developer_workstation").unwrap();
    assert_eq!(dev["token_count"], 5);
    let first = ok(&w, "templates_deploy", json!({ "id": "developer_workstation" }));
    assert_eq!(first["created"].as_array().unwrap().len(), 3, "{first}");
    assert_eq!(first["skipped"].as_array().unwrap().len(), 2, "{first}");
    assert!(first["skipped"].as_array().unwrap().iter().all(|s| s["reason"].as_str().unwrap().starts_with("Already deployed")));
    assert!(h(".ssh/id_rsa_backup").is_file() && h("projects/internal-api/.env").is_file() && h("Documents/passwords.txt").is_file());
    assert_eq!(std::fs::read_to_string(h(".ssh/id_rsa")).unwrap(), "MY REAL KEY");
    let again = ok(&w, "templates_deploy", json!({ "id": "developer_workstation" }));
    assert_eq!(again["created"].as_array().unwrap().len(), 0);
    assert_eq!(again["skipped"].as_array().unwrap().len(), 5);

    let tokens = ok(&w, "tokens_list", json!({}));
    let id_of = |path: &Path| -> String {
        tokens.as_array().unwrap().iter().find(|t| t["path"] == path.display().to_string()).unwrap()["id"].as_str().unwrap().to_string()
    };
    let ssh_id = id_of(&h(".ssh/id_rsa_backup"));
    let env_id = id_of(&h("projects/internal-api/.env"));
    let pw_id = id_of(&h("Documents/passwords.txt"));

    let removed = ok(&w, "tokens_delete", json!({ "id": aws_id, "removeFile": true }));
    assert_eq!((removed["files_deleted"].clone(), removed["folders_deleted"].clone()), (json!(1), json!(1)));
    assert!(removed["alerts_deleted"].as_i64().unwrap() >= 2);
    assert!(!aws_file.exists() && !h(".aws").exists(), "file and the folder ZHoneyPot created are gone");
    assert!(alerts_for(&w, &aws_id).is_empty());
    assert_eq!(ok(&w, "alerts_verify_chain", json!({}))["ok"], true, "chain re-sealed after removal");

    let batch = ok(&w, "tokens_delete_many", json!({ "ids": [ssh_id, env_id, "does-not-exist"], "removeFiles": true }));
    assert_eq!(batch["removed"].as_array().unwrap().len(), 2);
    assert_eq!(batch["failed"].as_array().unwrap().len(), 1);
    assert!(!h(".ssh/id_rsa_backup").exists() && !h("projects/internal-api").exists());
    assert!(h(".ssh/id_rsa").exists(), "folders that held the user's own files stay");
    assert!(h("projects/internal-tools").exists(), "unrelated decoys stay");

    let kept = ok(&w, "tokens_create", spec("npmrc", "~/.npmrc", "kept file"));
    ok(&w, "tokens_delete", json!({ "id": kept["id"], "removeFile": false }));
    assert!(h(".npmrc").exists(), "stop watching without deleting keeps the file");
    std::fs::remove_file(h(".npmrc")).unwrap();

    let pw_file = h("Documents/passwords.txt");
    wait_for("watcher armed on the password list", 8, || WATCHER_COUNT.load(Ordering::Relaxed) == 2);
    std::fs::remove_file(&pw_file).unwrap();
    wait_for("delete alert", 10, || has_alert(&w, &pw_id, "delete"));
    let mut auto = ok(&w, "autonomous_get_settings", json!({}));
    auto["self_heal_enabled"] = json!(true);
    auto["heal_delay_secs"] = json!(10);
    ok(&w, "autonomous_set_settings", json!({ "settings": auto }));
    tauri::async_runtime::block_on(async {
        zhoneypot_lib::autonomous::healer::tick(&db, 0).await;
        zhoneypot_lib::autonomous::healer::tick(&db, 0).await;
    });
    assert!(pw_file.is_file(), "healed");
    let healed = ok(&w, "tokens_get", json!({ "id": pw_id }));
    assert_eq!(healed["status"], "active");
    let content = std::fs::read(&pw_file).unwrap();
    assert_eq!(healed["content_hash"], json!(blake3::hash(&content).to_hex().to_string()), "hash follows the healed content");
    wait_for("healed file watched again", 10, || WATCHER_COUNT.load(Ordering::Relaxed) == 2);
    std::thread::sleep(Duration::from_millis(800));
    let _ = std::fs::read_to_string(&pw_file).unwrap();
    wait_for("read alert on the healed file", 10, || has_alert(&w, &pw_id, "read"));

    let before = alerts_for(&w, &pw_id).len();
    std::fs::write(&pw_file, "tampered\n").unwrap();
    std::thread::sleep(Duration::from_millis(1200));
    let muter = app.state::<zhoneypot_lib::watcher::WatchMuter>().inner().clone();
    let tx = app.state::<zhoneypot_lib::watcher::AlertSender>().0.clone();
    tauri::async_runtime::block_on(zhoneypot_lib::daemon::integrity_tick(&db, &muter, &tx));
    let tamper = alerts_for(&w, &pw_id).into_iter().filter(|a| a["raw_event"]["type"] == "content_tamper").collect::<Vec<_>>();
    assert_eq!(tamper.len(), 1);
    assert_eq!(tamper[0]["severity"], "critical");
    assert!(alerts_for(&w, &pw_id).len() > before);
    tauri::async_runtime::block_on(zhoneypot_lib::daemon::integrity_tick(&db, &muter, &tx));
    assert_eq!(alerts_for(&w, &pw_id).into_iter().filter(|a| a["raw_event"]["type"] == "content_tamper").count(), 1);

    let rule = ok(&w, "auto_responses_create", json!({ "rule": { "id": "", "name": "e2e", "token_filter": pw_id, "min_severity": "critical", "lock_file": false, "kill_process": false, "run_script": null, "enabled": true, "created_at": "" } }));
    assert!(ok(&w, "auto_responses_list", json!({})).as_array().unwrap().iter().any(|r| r["id"] == rule["id"]));
    ok(&w, "auto_responses_delete", json!({ "id": rule["id"] }));
    assert!(ok(&w, "auto_responses_list", json!({})).as_array().unwrap().is_empty());
    let baseline = ok(&w, "anomaly_get_baseline", json!({ "tokenId": pw_id }));
    assert!(baseline["total_accesses"].as_u64().unwrap() >= 1);
    let scan = ok(&w, "autonomous_scan", json!({ "extraPaths": [] }));
    for s in scan["suggestions"].as_array().unwrap() {
        assert!(!Path::new(s["suggested_path"].as_str().unwrap()).exists(), "scanner suggested an existing path: {s}");
    }

    let probe = ok(&w, "notifications_test_webhook", json!({ "url": hook_url }));
    assert_eq!(probe["ok"], true, "{probe}");
    assert!(call(&w, "notifications_test_webhook", json!({ "url": "ftp://nope" })).is_err());
    let audit = ok(&w, "network_audit_list", json!({ "limit": 50 }));
    let audit = audit.as_array().unwrap();
    assert!(audit.iter().any(|e| e["purpose"] == "webhook test" && e["success"] == true));
    assert!(audit.iter().any(|e| e["purpose"] == "alert webhook" && e["destination"] == "127.0.0.1"));
    assert!(audit.iter().all(|e| !e["destination"].as_str().unwrap().contains("/hook")), "full URLs are never stored");

    let results = ok(&w, "self_test_run", json!({}));
    let failed: Vec<&Value> = results.as_array().unwrap().iter().filter(|r| r["passed"] == false).collect();
    assert!(failed.is_empty(), "self-test failures: {failed:?}");
    assert_eq!(results.as_array().unwrap().len(), 26);
    assert_eq!(ok(&w, "alerts_verify_chain", json!({}))["ok"], true);

    ok(&w, "app_reset", json!({}));
    assert!(ok(&w, "tokens_list", json!({})).as_array().unwrap().is_empty());
    assert!(ok(&w, "alerts_list", json!({ "limit": 10 })).as_array().unwrap().is_empty());
    assert!(!h("projects").exists() && !h("Documents").exists(), "created folders removed");
    assert_eq!(std::fs::read_to_string(h(".ssh/id_rsa")).unwrap(), "MY REAL KEY", "the user's own file survives a reset");
    wait_for("all watches released", 8, || WATCHER_COUNT.load(Ordering::Relaxed) == 0);
    assert_eq!(ok(&w, "settings_get", json!({}))["notifications"]["webhook_url"], Value::Null);

    let files: Vec<PathBuf> = walk(&home).into_iter().filter(|p| p.is_file()).collect();
    assert_eq!(files, vec![h(".ssh/id_rsa")], "the only file left in home is the user's own");

    let _ = std::fs::remove_dir_all(&root);
}

fn walk(p: &Path) -> Vec<PathBuf> {
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(p) {
        for e in rd.flatten() {
            out.push(e.path());
            out.extend(walk(&e.path()));
        }
    }
    out
}
