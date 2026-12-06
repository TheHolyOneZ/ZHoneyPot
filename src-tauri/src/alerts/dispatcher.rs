use crate::domain::alert::Alert;
use crate::domain::token::Token;
use crate::storage::{tokens_repo, Db};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Runtime};
use tokio::sync::mpsc;

use super::channels::{desktop, log_file, webhook};

pub struct AlertContext {
    pub token_label: String,
    pub token_path: Option<String>,
    pub actor: Option<String>,
}

impl AlertContext {
    pub fn build(alert: &Alert, token: Option<&Token>) -> Self {
        let token_label = token
            .map(|t| {
                let name = t
                    .display_name
                    .clone()
                    .filter(|n| !n.trim().is_empty())
                    .unwrap_or_else(|| kind_label(t));
                let inner = alert
                    .raw_event
                    .as_ref()
                    .and_then(|r| r.get("path"))
                    .and_then(|p| p.as_str())
                    .and_then(|p| p.strip_prefix(&format!("{}/", t.path)));
                match inner {
                    Some(rel) => format!("{rel} in {name}"),
                    None => name,
                }
            })
            .unwrap_or_else(|| format!("token {}", &alert.token_id[..alert.token_id.len().min(8)]));
        let actor = alert
            .process_info
            .as_ref()
            .and_then(|p| p.exe.as_deref().or(p.cmdline.as_deref()))
            .and_then(|s| s.split_whitespace().next())
            .map(|s| s.rsplit('/').next().unwrap_or(s).to_string());
        Self { token_label, token_path: token.map(|t| t.path.clone()), actor }
    }

    pub fn verb(alert: &Alert) -> &'static str {
        use crate::domain::alert::EventKind::*;
        match alert.event_kind {
            Read => "read",
            Write => "modified",
            Rename => "moved",
            Delete => "deleted",
            Attr => "changed permissions on",
            Test => "test-fired",
        }
    }

    pub fn sentence(&self, alert: &Alert) -> String {
        let who = self.actor.clone().unwrap_or_else(|| "An unknown process".into());
        format!("{who} {} {}", Self::verb(alert), self.token_label)
    }
}

fn kind_label(t: &Token) -> String {
    let raw = serde_json::to_string(&t.kind).unwrap_or_default();
    raw.trim_matches('"').replace('_', " ")
}

pub fn spawn<R: Runtime>(mut rx: mpsc::Receiver<Alert>, db: Db, app: AppHandle<R>, jsonl_path: PathBuf, http: reqwest::Client) {
    tokio::spawn(async move {
        while let Some(alert) = rx.recv().await {
            let settings = crate::storage::settings_repo::load(&db).await.unwrap_or_default();
            let token = tokens_repo::get(&db, &alert.token_id).await.ok();
            let ctx = AlertContext::build(&alert, token.as_ref());

            let _ = app.emit(crate::ipc::events::ALERT_NEW, &alert);

            if settings.notifications.desktop_enabled {
                let a = alert.clone();
                let summary = ctx.sentence(&alert);
                let body = ctx.token_path.clone().unwrap_or_default();
                tokio::task::spawn_blocking(move || desktop::send(&a, &summary, &body));
            }

            let a = alert.clone();
            let p = jsonl_path.clone();
            tokio::task::spawn_blocking(move || log_file::append(&a, &p));

            if let Some(url) = settings.notifications.webhook_url.clone().filter(|u| !u.trim().is_empty()) {
                let a = alert.clone();
                let client = http.clone();
                let db_audit = db.clone();
                let audit = settings.network_audit_enabled;
                let sentence = ctx.sentence(&alert);
                let path = ctx.token_path.clone();
                tokio::spawn(async move {
                    let outcome = webhook::send(&a, &sentence, path.as_deref(), &url, &client).await;
                    if audit {
                        webhook::record_audit(&db_audit, &url, "alert webhook", &outcome).await;
                    }
                });
            }

            crate::daemon::tray::refresh(&app, &db).await;
        }
    });
}
