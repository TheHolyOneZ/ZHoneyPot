use crate::alerts::chain;
use crate::domain::alert::Alert;
use crate::error::Result;
use crate::storage::{alerts_repo, Db};
use serde::Serialize;
use tauri::{AppHandle, State, Runtime};

#[tauri::command]
pub async fn alerts_list(db: State<'_, Db>, limit: Option<u32>) -> Result<Vec<Alert>> {
    alerts_repo::list(&db, limit.unwrap_or(100)).await
}

#[tauri::command]
pub async fn alerts_get(db: State<'_, Db>, id: String) -> Result<Alert> {
    alerts_repo::get(&db, &id).await
}

#[tauri::command]
pub async fn alerts_acknowledge<R: Runtime>(app: AppHandle<R>, db: State<'_, Db>, id: String, note: Option<String>) -> Result<()> {
    alerts_repo::acknowledge(&db, &id, note.as_deref()).await?;
    crate::daemon::tray::refresh(&app, &db).await;
    Ok(())
}

#[tauri::command]
pub async fn alerts_acknowledge_all<R: Runtime>(app: AppHandle<R>, db: State<'_, Db>) -> Result<u64> {
    let n = alerts_repo::acknowledge_all(&db).await?;
    crate::daemon::tray::refresh(&app, &db).await;
    Ok(n)
}

#[derive(Serialize)]
pub struct AlertCounts {
    pub unreviewed: i64,
    pub total: i64,
}

#[tauri::command]
pub async fn alerts_counts(db: State<'_, Db>) -> Result<AlertCounts> {
    let (unreviewed, total): (i64, i64) = sqlx::query_as(
        "SELECT COALESCE(SUM(CASE WHEN acknowledged = 0 AND is_test = 0 THEN 1 ELSE 0 END), 0), COUNT(*) FROM alerts",
    )
    .fetch_one(&*db)
    .await?;
    Ok(AlertCounts { unreviewed, total })
}

#[derive(Serialize)]
pub struct ChainVerifyResult {
    pub ok: bool,
    pub tampered_at_seq: Option<i64>,
    pub length: i64,
}

#[tauri::command]
pub async fn alerts_verify_chain(db: State<'_, Db>) -> Result<ChainVerifyResult> {
    let result = chain::verify(&db).await?;
    let (length,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM alert_chain").fetch_one(&*db).await?;
    Ok(ChainVerifyResult { ok: result.ok, tampered_at_seq: result.tampered_at_seq, length })
}

#[tauri::command]
pub async fn alerts_rebuild_chain(db: State<'_, Db>) -> Result<usize> {
    chain::rebuild(&db).await
}
