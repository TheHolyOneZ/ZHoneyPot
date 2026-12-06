use crate::alerts::chain;
use crate::domain::alert::Alert;
use crate::domain::token::{Token, TokenSpec};
use crate::error::{AppError, Result};
use crate::storage::{tokens_repo, Db};
use crate::tokens;
use crate::watcher::{AlertSender, WatchMuter, WatcherRegistrar};
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Manager, Runtime, State};

#[derive(Serialize)]
pub struct PathCheck {
    pub path: String,
    pub absolute: bool,
    pub exists: bool,
    pub tracked: bool,
    pub writable: bool,
}

async fn check_path(db: &Db, raw: &str) -> Result<PathCheck> {
    let path = tokens::expand_path(raw);
    let p = Path::new(&path);
    let absolute = p.is_absolute();
    let exists = absolute && p.exists();
    let tracked = tokens_repo::get_by_path(db, &path).await?.is_some();
    let writable = absolute && tokens::can_create_at(p);
    Ok(PathCheck { path, absolute, exists, tracked, writable })
}

pub async fn create_token<R: Runtime>(db: &Db, app: &AppHandle<R>, mut spec: TokenSpec) -> Result<Token> {
    let check = check_path(db, &spec.path).await?;
    if !check.absolute {
        return Err(AppError::Other(format!(
            "Use a full path that starts with / or ~/ (got \"{}\").",
            spec.path
        )));
    }
    if check.tracked {
        return Err(AppError::Other(format!("A token already watches {}.", check.path)));
    }
    if check.exists {
        return Err(AppError::Other(format!(
            "{} already exists. ZHoneyPot never overwrites existing files, so pick a path that is free.",
            check.path
        )));
    }
    if !check.writable {
        return Err(AppError::Other(format!("You don't have permission to write to {}.", check.path)));
    }
    spec.path = check.path;

    let created_dirs = tokens::missing_ancestors(Path::new(&spec.path));
    let generated = match tokens::deploy(&spec) {
        Ok(g) => g,
        Err(e) => {
            tokens::remove_deployed(&spec.kind, &spec.path);
            tokens::remove_empty_dirs(&created_dirs);
            return Err(e);
        }
    };

    let token = match tokens_repo::insert_with_dirs(db, &spec, &generated.content_hash, &created_dirs).await {
        Ok(t) => t,
        Err(e) => {
            tokens::remove_deployed(&spec.kind, &spec.path);
            tokens::remove_empty_dirs(&created_dirs);
            return Err(e);
        }
    };

    if let Some(reg) = app.try_state::<WatcherRegistrar>() {
        reg.add(&token.path);
    }

    tracing::info!("Token created: {} at {}", token.id, token.path);
    Ok(token)
}

#[derive(Serialize)]
pub struct RemovalFailure {
    pub id: String,
    pub reason: String,
}

#[derive(Serialize)]
pub struct RemovalSummary {
    pub removed: Vec<String>,
    pub files_deleted: usize,
    pub folders_deleted: usize,
    pub alerts_deleted: i64,
    pub failed: Vec<RemovalFailure>,
}

pub async fn delete_tokens<R: Runtime>(
    db: &Db,
    app: &AppHandle<R>,
    ids: &[String],
    remove_files: bool,
) -> Result<RemovalSummary> {
    let mut targets = Vec::new();
    let mut failed = Vec::new();
    for id in ids {
        match tokens_repo::get(db, id).await {
            Ok(t) => targets.push(t),
            Err(e) => failed.push(RemovalFailure { id: id.clone(), reason: e.to_string() }),
        }
    }
    if targets.is_empty() {
        return Ok(RemovalSummary { removed: vec![], files_deleted: 0, folders_deleted: 0, alerts_deleted: 0, failed });
    }

    let mut alerts_deleted = 0i64;
    for t in &targets {
        let (n,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM alerts WHERE token_id = ?")
            .bind(&t.id)
            .fetch_one(db)
            .await?;
        alerts_deleted += n;
    }
    let chain_was_intact = if alerts_deleted > 0 { chain::verify(db).await?.ok } else { true };

    let mut tx = db.begin().await?;
    for t in &targets {
        sqlx::query("DELETE FROM alert_chain WHERE alert_id IN (SELECT id FROM alerts WHERE token_id = ?)")
            .bind(&t.id)
            .execute(&mut *tx)
            .await?;
        sqlx::query("DELETE FROM tokens WHERE id = ?").bind(&t.id).execute(&mut *tx).await?;
    }
    tx.commit().await?;

    if alerts_deleted > 0 && chain_was_intact {
        chain::rebuild(db).await?;
    }

    let registrar = app.try_state::<WatcherRegistrar>();
    let muter = app.try_state::<WatchMuter>();
    let mut files_deleted = 0;
    let mut folders_deleted = 0;
    for t in &targets {
        if let Some(r) = registrar.as_ref() {
            r.remove(&t.path);
        }
        if remove_files {
            if let Some(m) = muter.as_ref() {
                m.mute(&t.path);
            }
            if tokens::remove_deployed(&t.kind, &t.path) {
                files_deleted += 1;
            }
        }
    }
    if remove_files {
        let mut dirs: Vec<String> = targets.iter().flat_map(|t| t.created_dirs.clone()).collect();
        dirs.sort_by(|a, b| b.matches('/').count().cmp(&a.matches('/').count()).then_with(|| a.cmp(b)));
        dirs.dedup();
        folders_deleted = tokens::remove_empty_dirs(&dirs);
    }

    tracing::info!(
        "Removed {} tokens ({} files, {} folders, {} alerts)",
        targets.len(),
        files_deleted,
        folders_deleted,
        alerts_deleted
    );

    Ok(RemovalSummary {
        removed: targets.into_iter().map(|t| t.id).collect(),
        files_deleted,
        folders_deleted,
        alerts_deleted,
        failed,
    })
}

#[tauri::command]
pub async fn tokens_list(db: State<'_, Db>) -> Result<Vec<Token>> {
    tokens_repo::list(&db).await
}

#[tauri::command]
pub async fn tokens_get(db: State<'_, Db>, id: String) -> Result<Token> {
    tokens_repo::get(&db, &id).await
}

#[tauri::command]
pub async fn tokens_check_path(db: State<'_, Db>, path: String) -> Result<PathCheck> {
    check_path(&db, &path).await
}

#[tauri::command]
pub async fn tokens_create<R: Runtime>(db: State<'_, Db>, app: AppHandle<R>, spec: TokenSpec) -> Result<Token> {
    create_token(&db, &app, spec).await
}

#[tauri::command]
pub async fn tokens_delete<R: Runtime>(
    db: State<'_, Db>,
    app: AppHandle<R>,
    id: String,
    remove_file: Option<bool>,
) -> Result<RemovalSummary> {
    let summary = delete_tokens(&db, &app, std::slice::from_ref(&id), remove_file.unwrap_or(false)).await?;
    if let Some(f) = summary.failed.first() {
        return Err(AppError::Other(f.reason.clone()));
    }
    Ok(summary)
}

#[tauri::command]
pub async fn tokens_delete_many<R: Runtime>(
    db: State<'_, Db>,
    app: AppHandle<R>,
    ids: Vec<String>,
    remove_files: bool,
) -> Result<RemovalSummary> {
    delete_tokens(&db, &app, &ids, remove_files).await
}

#[tauri::command]
pub async fn tokens_test_trigger<R: Runtime>(db: State<'_, Db>, app: AppHandle<R>, id: String) -> Result<Alert> {
    use crate::domain::alert::EventKind;
    use crate::storage::alerts_repo;

    let token = tokens_repo::get(&db, &id).await?;

    let alert = alerts_repo::insert(
        &db,
        alerts_repo::NewAlert {
            token_id: token.id.clone(),
            event_kind: EventKind::Test,
            severity: token.severity.clone(),
            is_test: true,
            forensics: None,
            raw_event: Some(serde_json::json!({ "source": "test_button", "path": token.path })),
        },
    )
    .await?;
    chain::append(&db, &alert).await?;

    if let Some(sender) = app.try_state::<AlertSender>() {
        let _ = sender.0.send(alert.clone()).await;
    }

    tracing::info!("Test trigger fired for token {}", id);
    Ok(alert)
}
