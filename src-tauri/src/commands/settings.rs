use crate::alerts::channels::webhook;
use crate::domain::settings::AppSettings;
use crate::error::{AppError, Result};
use crate::storage::{settings_repo, Db};
use serde::Serialize;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager, State, Runtime};
use tauri_plugin_autostart::ManagerExt;

fn validate_url(url: &Option<String>) -> Result<()> {
    if let Some(u) = url.as_deref().map(str::trim).filter(|u| !u.is_empty()) {
        match reqwest::Url::parse(u) {
            Ok(parsed) if matches!(parsed.scheme(), "http" | "https") && parsed.host_str().is_some() => {}
            _ => {
                return Err(AppError::Other(format!(
                    "\"{u}\" isn't a web address. It should start with https://"
                )))
            }
        }
    }
    Ok(())
}

fn apply_autostart<R: Runtime>(app: &AppHandle<R>, enabled: bool) {
    if app.try_state::<tauri_plugin_autostart::AutoLaunchManager>().is_none() {
        return;
    }
    let mgr = app.autolaunch();
    let result = if enabled { mgr.enable() } else { mgr.disable() };
    if let Err(e) = result {
        tracing::warn!("Could not update autostart: {e}");
    }
}

#[tauri::command]
pub async fn settings_get(db: State<'_, Db>) -> Result<AppSettings> {
    settings_repo::load(&db).await
}

#[tauri::command]
pub async fn settings_set<R: Runtime>(app: AppHandle<R>, db: State<'_, Db>, mut settings: AppSettings) -> Result<()> {
    validate_url(&settings.notifications.webhook_url)?;
    settings.notifications.webhook_url = settings
        .notifications
        .webhook_url
        .map(|u| u.trim().to_string())
        .filter(|u| !u.is_empty());

    settings_repo::save(&db, &settings).await?;
    apply_autostart(&app, settings.daemon.autostart);
    crate::commands::daemon::CLOSE_TO_TRAY.store(settings.daemon.close_to_tray, Ordering::Relaxed);
    crate::daemon::tray::refresh(&app, &db).await;
    Ok(())
}

#[derive(Serialize)]
pub struct WebhookTestResult {
    pub ok: bool,
    pub detail: String,
}

#[tauri::command]
pub async fn notifications_test_webhook(db: State<'_, Db>, url: String) -> Result<WebhookTestResult> {
    let url = url.trim().to_string();
    validate_url(&Some(url.clone()))?;
    if url.is_empty() {
        return Err(AppError::Other("Enter a webhook address first.".into()));
    }

    let now = time::OffsetDateTime::now_utc();
    let alert = crate::domain::alert::Alert {
        id: "test-webhook".into(),
        token_id: "test".into(),
        triggered_at: now,
        event_kind: crate::domain::alert::EventKind::Test,
        severity: crate::domain::token::Severity::Info,
        is_test: true,
        process_info: None,
        network_info: vec![],
        raw_event: None,
        acknowledged: false,
        ack_at: None,
        note: None,
    };

    let client = reqwest::Client::new();
    let outcome = webhook::send(
        &alert,
        "ZHoneyPot can reach this webhook",
        None,
        &url,
        &client,
    )
    .await;

    let settings = settings_repo::load(&db).await.unwrap_or_default();
    if settings.network_audit_enabled {
        webhook::record_audit(&db, &url, "webhook test", &outcome).await;
    }

    Ok(WebhookTestResult { ok: outcome.success, detail: outcome.detail })
}

#[derive(Serialize, sqlx::FromRow)]
pub struct NetworkAuditEntry {
    pub id: i64,
    pub at: String,
    pub destination: String,
    pub purpose: String,
    pub success: bool,
    pub bytes_sent: i64,
}

#[tauri::command]
pub async fn network_audit_list(db: State<'_, Db>, limit: Option<u32>) -> Result<Vec<NetworkAuditEntry>> {
    let rows = sqlx::query_as::<_, NetworkAuditEntry>(
        "SELECT id, at, destination, purpose, success, bytes_sent FROM network_audit ORDER BY id DESC LIMIT ?",
    )
    .bind(limit.unwrap_or(50))
    .fetch_all(&*db)
    .await?;
    Ok(rows)
}

#[tauri::command]
pub async fn app_reset<R: Runtime>(app: AppHandle<R>, db: State<'_, Db>) -> Result<()> {
    let tokens = crate::storage::tokens_repo::list(&db).await.unwrap_or_default();
    let ids: Vec<String> = tokens.iter().map(|t| t.id.clone()).collect();
    crate::commands::tokens::delete_tokens(&db, &app, &ids, true).await?;

    let mut tx = db.begin().await?;
    for table in [
        "alert_chain",
        "alerts",
        "heal_queue",
        "auto_responses",
        "access_baseline",
        "network_audit",
        "tokens",
        "settings",
    ] {
        sqlx::query(&format!("DELETE FROM {table}")).execute(&mut *tx).await?;
    }
    tx.commit().await?;

    let defaults = AppSettings::default();
    apply_autostart(&app, defaults.daemon.autostart);
    crate::commands::daemon::CLOSE_TO_TRAY.store(defaults.daemon.close_to_tray, Ordering::Relaxed);
    crate::daemon::tray::refresh(&app, &db).await;

    tracing::warn!("App reset: {} tokens and all data wiped by user", tokens.len());
    Ok(())
}
