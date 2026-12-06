use sqlx::migrate::Migrator;
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;
use std::path::{Path, PathBuf};
use time::OffsetDateTime;
use zhoneypot_lib::alerts::chain;
use zhoneypot_lib::domain::alert::{Alert, EventKind};
use zhoneypot_lib::domain::token::Severity;
use zhoneypot_lib::storage::{self, alerts_repo, tokens_repo};

const OLD_MIGRATIONS: [&str; 3] = ["0001_init.sql", "0002_hashchain.sql", "0003_autonomous.sql"];

fn hash_0_1_0(prev: &str, alert: &Alert) -> String {
    let payload = format!("{}{}", prev, serde_json::to_string(alert).unwrap());
    blake3::hash(payload.as_bytes()).to_hex().to_string()
}

async fn seal_0_1_0(pool: &SqlitePool, alert: &Alert) {
    let prev: Option<(String,)> = sqlx::query_as("SELECT entry_hash FROM alert_chain ORDER BY seq DESC LIMIT 1")
        .fetch_optional(pool)
        .await
        .unwrap();
    let prev = prev.map(|(h,)| h).unwrap_or_else(|| "GENESIS".to_string());
    sqlx::query("INSERT INTO alert_chain (alert_id, prev_hash, entry_hash) VALUES (?, ?, ?)")
        .bind(&alert.id)
        .bind(&prev)
        .bind(hash_0_1_0(&prev, alert))
        .execute(pool)
        .await
        .unwrap();
}

async fn rebuild_0_1_0(pool: &SqlitePool) {
    sqlx::query("DELETE FROM alert_chain").execute(pool).await.unwrap();
    let mut alerts = alerts_repo::list(pool, 1000).await.unwrap();
    alerts.sort_by_key(|a| a.triggered_at);
    for a in &alerts {
        seal_0_1_0(pool, a).await;
    }
}

fn alert(token_id: &str) -> alerts_repo::NewAlert {
    alerts_repo::NewAlert {
        token_id: token_id.into(),
        event_kind: EventKind::Read,
        severity: Severity::Critical,
        is_test: false,
        forensics: None,
        raw_event: Some(serde_json::json!({ "path": "/home/demo/.aws/credentials" })),
    }
}

fn scratch() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("zhp-upgrade-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("migrations")).unwrap();
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/storage/migrations");
    for name in OLD_MIGRATIONS {
        std::fs::copy(src.join(name), dir.join("migrations").join(name)).unwrap();
    }
    dir
}

#[tokio::test]
async fn opens_a_database_left_by_0_1_0() {
    let dir = scratch();
    let db_path = dir.join("zhoneypot.db");

    let old = SqlitePoolOptions::new()
        .max_connections(1)
        .connect(&format!("sqlite://{}?mode=rwc", db_path.display()))
        .await
        .unwrap();
    Migrator::new(dir.join("migrations")).await.unwrap().run(&old).await.unwrap();

    let now = OffsetDateTime::now_utc();
    sqlx::query(
        "INSERT INTO tokens (id, kind, path, display_name, metadata, content_hash, status, severity, callback_url, created_at, updated_at)
         VALUES ('tok-old', 'aws_credentials', '/home/demo/.aws/credentials', 'AWS credentials', '{}', 'abc', 'active', 'critical', NULL, ?, ?)",
    )
    .bind(now)
    .bind(now)
    .execute(&old)
    .await
    .unwrap();

    let first = alerts_repo::insert(&old, alert("tok-old")).await.unwrap();
    seal_0_1_0(&old, &first).await;
    let second = alerts_repo::insert(&old, alert("tok-old")).await.unwrap();
    seal_0_1_0(&old, &second).await;
    alerts_repo::acknowledge(&old, &second.id, Some("checked it myself")).await.unwrap();
    rebuild_0_1_0(&old).await;
    old.close().await;

    let db = storage::open(&db_path).await.expect("0.1.1 opens a 0.1.0 database");

    let applied: Vec<(i64,)> = sqlx::query_as("SELECT version FROM _sqlx_migrations ORDER BY version")
        .fetch_all(&db)
        .await
        .unwrap();
    assert_eq!(applied.iter().map(|(v,)| *v).collect::<Vec<_>>(), vec![1, 2, 3, 4]);

    let tokens = tokens_repo::list(&db).await.unwrap();
    assert_eq!(tokens.len(), 1);
    assert_eq!(tokens[0].display_name.as_deref(), Some("AWS credentials"));
    assert!(tokens[0].created_dirs.is_empty());

    let reviewed = alerts_repo::get(&db, &second.id).await.unwrap();
    assert!(reviewed.acknowledged);
    assert_eq!(reviewed.note.as_deref(), Some("checked it myself"));

    let verdict = chain::verify(&db).await.unwrap();
    assert!(verdict.ok, "a chain sealed by 0.1.0 still verifies, broke at {:?}", verdict.tampered_at_seq);

    let third = alerts_repo::insert(&db, alert("tok-old")).await.unwrap();
    chain::append(&db, &third).await.unwrap();
    alerts_repo::acknowledge(&db, &first.id, None).await.unwrap();
    alerts_repo::acknowledge(&db, &third.id, Some("new alert, reviewed in 0.1.1")).await.unwrap();
    let verdict = chain::verify(&db).await.unwrap();
    assert!(verdict.ok, "old and new links verify together, broke at {:?}", verdict.tampered_at_seq);

    sqlx::query("UPDATE alerts SET severity = 'info' WHERE id = ?")
        .bind(&first.id)
        .execute(&db)
        .await
        .unwrap();
    let verdict = chain::verify(&db).await.unwrap();
    assert!(!verdict.ok, "editing an old alert still breaks the chain");

    db.close().await;
    let _ = std::fs::remove_dir_all(&dir);
}
