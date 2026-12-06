use crate::domain::template::DeploymentTemplate;
use crate::domain::token::Token;
use crate::error::{AppError, Result};
use crate::storage::Db;
use serde::Serialize;
use tauri::{AppHandle, State, Runtime};

#[derive(Serialize)]
pub struct SkippedItem {
    pub name: String,
    pub reason: String,
}

#[derive(Serialize)]
pub struct TemplateDeployResult {
    pub created: Vec<Token>,
    pub skipped: Vec<SkippedItem>,
}

#[tauri::command]
pub async fn templates_list() -> Result<Vec<DeploymentTemplate>> {
    Ok(crate::templates::list())
}

#[tauri::command]
pub async fn templates_deploy<R: Runtime>(db: State<'_, Db>, app: AppHandle<R>, id: String) -> Result<TemplateDeployResult> {
    let items = crate::templates::items(&id)
        .ok_or_else(|| AppError::Other(format!("Unknown template \"{id}\"")))?;

    let mut created = Vec::new();
    let mut skipped = Vec::new();

    for item in items {
        let name = item.display_name.to_string();
        let mut already = None;
        for p in item.candidate_paths() {
            if let Some(t) = crate::storage::tokens_repo::get_by_path(&db, &p.display().to_string()).await? {
                already = Some(t.path);
                break;
            }
        }
        if let Some(path) = already {
            skipped.push(SkippedItem { name, reason: format!("Already deployed at {path}") });
            continue;
        }
        let spec = match item.resolve() {
            Ok(s) => s,
            Err(reason) => {
                skipped.push(SkippedItem { name, reason });
                continue;
            }
        };
        match super::tokens::create_token(&db, &app, spec).await {
            Ok(t) => created.push(t),
            Err(e) => skipped.push(SkippedItem { name, reason: e.to_string() }),
        }
    }

    Ok(TemplateDeployResult { created, skipped })
}
