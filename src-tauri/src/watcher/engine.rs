use crate::storage::{alerts_repo, tokens_repo, Db};
use notify::RecursiveMode;
use notify_debouncer_full::{new_debouncer, DebounceEventResult, DebouncedEvent};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::{atomic::Ordering, Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::mpsc;

use super::{classifier, WatchCmd};
use crate::commands::daemon::WATCHER_COUNT;

type DedupKey = (String, String);
type DedupMap = Arc<Mutex<HashMap<DedupKey, (Instant, u32)>>>;

const DEDUP_WINDOW: Duration = Duration::from_secs(30);
const RECONCILE_EVERY: Duration = Duration::from_secs(5);

pub struct WatcherEngine {
    db: Db,
    alert_tx: mpsc::Sender<crate::domain::alert::Alert>,
    cmd_rx: std::sync::mpsc::Receiver<WatchCmd>,
    cmd_tx: std::sync::mpsc::Sender<WatchCmd>,
    muter: super::WatchMuter,
}

impl WatcherEngine {
    pub fn new(
        db: Db,
        alert_tx: mpsc::Sender<crate::domain::alert::Alert>,
        cmd_rx: std::sync::mpsc::Receiver<WatchCmd>,
        cmd_tx: std::sync::mpsc::Sender<WatchCmd>,
        muter: super::WatchMuter,
    ) -> Self {
        Self { db, alert_tx, cmd_rx, cmd_tx, muter }
    }

    pub async fn run(self) {
        let db = self.db.clone();
        let tx = self.alert_tx.clone();
        let dedup: DedupMap = Arc::new(Mutex::new(HashMap::new()));
        let cmd_rx = self.cmd_rx;
        let cmd_tx = self.cmd_tx;
        let muter = self.muter;

        let (event_tx, mut event_rx) = mpsc::channel::<DebouncedEvent>(256);
        let db_for_init = db.clone();
        let arm_muter = muter.clone();

        std::thread::spawn(move || {
            let rt = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .expect("watcher runtime");

            let mut debouncer = match new_debouncer(
                Duration::from_millis(300),
                None,
                move |result: DebounceEventResult| {
                    if let Ok(events) = result {
                        for event in events {
                            let _ = event_tx.blocking_send(event);
                        }
                    }
                },
            ) {
                Ok(d) => d,
                Err(e) => {
                    tracing::error!("Failed to create file watcher: {e}");
                    return;
                }
            };

            let mut wanted: HashSet<PathBuf> = rt
                .block_on(async { tokens_repo::list(&db_for_init).await.unwrap_or_default() })
                .into_iter()
                .map(|t| PathBuf::from(t.path))
                .collect();
            let mut watched: HashSet<PathBuf> = HashSet::new();

            let watch = |debouncer: &mut notify_debouncer_full::Debouncer<_, _>,
                         watched: &mut HashSet<PathBuf>,
                         path: &Path| {
                if !path.exists() || watched.contains(path) {
                    return;
                }
                let mode = if path.is_dir() {
                    RecursiveMode::Recursive
                } else {
                    RecursiveMode::NonRecursive
                };
                if path.is_dir() {
                    arm_muter.mute_for(&path.to_string_lossy(), Duration::from_millis(1500));
                }
                match debouncer.watch(path, mode) {
                    Ok(_) => {
                        watched.insert(path.to_path_buf());
                        tracing::info!("Watching {}", path.display());
                    }
                    Err(e) => tracing::warn!("Failed to watch {}: {e}", path.display()),
                }
            };

            let unwatch = |debouncer: &mut notify_debouncer_full::Debouncer<_, _>,
                           watched: &mut HashSet<PathBuf>,
                           path: &Path| {
                if watched.remove(path) {
                    let _ = debouncer.unwatch(path);
                }
            };

            for path in wanted.clone() {
                watch(&mut debouncer, &mut watched, &path);
            }
            WATCHER_COUNT.store(watched.len(), Ordering::Relaxed);
            tracing::info!("Watcher armed {} of {} token paths", watched.len(), wanted.len());

            let mut last_reconcile = Instant::now();
            loop {
                match cmd_rx.recv_timeout(Duration::from_millis(500)) {
                    Ok(WatchCmd::Add(path)) => {
                        wanted.insert(path.clone());
                        watch(&mut debouncer, &mut watched, &path);
                    }
                    Ok(WatchCmd::Remove(path)) => {
                        wanted.remove(&path);
                        unwatch(&mut debouncer, &mut watched, &path);
                    }
                    Ok(WatchCmd::Rewatch(path)) => {
                        unwatch(&mut debouncer, &mut watched, &path);
                        if wanted.contains(&path) {
                            watch(&mut debouncer, &mut watched, &path);
                        }
                    }
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                }

                if last_reconcile.elapsed() >= RECONCILE_EVERY {
                    last_reconcile = Instant::now();
                    for path in wanted.clone() {
                        let exists = path.exists();
                        if exists && !watched.contains(&path) {
                            watch(&mut debouncer, &mut watched, &path);
                        } else if !exists && watched.contains(&path) {
                            unwatch(&mut debouncer, &mut watched, &path);
                        }
                    }
                }

                WATCHER_COUNT.store(watched.len(), Ordering::Relaxed);
            }
        });

        let dedup_pruner = dedup.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(60)).await;
                if let Ok(mut map) = dedup_pruner.lock() {
                    map.retain(|_, (ts, _)| ts.elapsed() < DEDUP_WINDOW * 4);
                }
            }
        });

        while let Some(event) = event_rx.recv().await {
            let Some(event_kind) = classifier::classify(&event.kind) else { continue };

            for path in &event.paths {
                let path_str = path.to_string_lossy().to_string();

                if muter.is_muted(&path_str) {
                    tracing::debug!("Suppressed self-triggered event for {path_str}");
                    continue;
                }

                let token = match tokens_repo::find_for_event_path(&db, &path_str).await {
                    Ok(Some(t)) => t,
                    _ => continue,
                };

                if matches!(
                    event_kind,
                    crate::domain::alert::EventKind::Delete | crate::domain::alert::EventKind::Rename
                ) && path_str == token.path
                {
                    let _ = cmd_tx.send(WatchCmd::Rewatch(PathBuf::from(&token.path)));
                }

                let kind_str = format!("{:?}", event_kind);
                let key = (token.id.clone(), kind_str.clone());
                let suppressed = match dedup.lock() {
                    Ok(mut map) => match map.get_mut(&key) {
                        Some((ts, count)) if ts.elapsed() < DEDUP_WINDOW => {
                            *count += 1;
                            true
                        }
                        Some((ts, count)) => {
                            *ts = Instant::now();
                            *count = 0;
                            false
                        }
                        None => {
                            map.insert(key.clone(), (Instant::now(), 0));
                            false
                        }
                    },
                    Err(_) => false,
                };

                if suppressed {
                    tracing::debug!("Suppressed duplicate alert for {} ({kind_str})", token.id);
                    continue;
                }

                let path_for_forensics = path_str.clone();
                let forensics = tokio::task::spawn_blocking(move || {
                    crate::forensics::capture_for_path(&path_for_forensics)
                })
                .await
                .ok();

                let pid_hint = forensics
                    .as_ref()
                    .and_then(|f| f.process.as_ref())
                    .and_then(|p| p.pid);

                let autonomous = crate::daemon::load_autonomous_settings(&db).await;
                let anomaly = if autonomous.anomaly_detection_enabled {
                    crate::autonomous::anomaly::observe(&db, &token.id, time::OffsetDateTime::now_utc()).await
                } else {
                    crate::domain::autonomous::AnomalyFlags { is_anomalous: false, reason: None }
                };

                let mut raw = serde_json::json!({ "path": path_str });
                if let Some(reason) = anomaly.reason.as_ref() {
                    raw["anomaly"] = serde_json::json!(reason);
                }

                let new_alert = alerts_repo::NewAlert {
                    token_id: token.id.clone(),
                    event_kind: event_kind.clone(),
                    severity: if anomaly.is_anomalous {
                        bump_severity(&token.severity)
                    } else {
                        token.severity.clone()
                    },
                    is_test: false,
                    forensics,
                    raw_event: Some(raw),
                };

                if let Ok(alert) = alerts_repo::insert(&db, new_alert).await {
                    let _ = crate::alerts::chain::append(&db, &alert).await;
                    let _ = tokens_repo::touch_triggered(&db, &token.id).await;

                    let token_path = token.path.clone();
                    let alert_for_resp = alert.clone();
                    let db_resp = db.clone();
                    tokio::spawn(async move {
                        crate::autonomous::responder::execute(&db_resp, &alert_for_resp, &token_path, pid_hint)
                            .await;
                    });

                    let _ = tx.send(alert).await;
                }
            }
        }
    }
}

fn bump_severity(s: &crate::domain::token::Severity) -> crate::domain::token::Severity {
    use crate::domain::token::Severity;
    match s {
        Severity::Info => Severity::Warn,
        Severity::Warn => Severity::Critical,
        Severity::Critical => Severity::Critical,
    }
}
