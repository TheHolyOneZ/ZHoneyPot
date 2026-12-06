use crate::domain::alert::Alert;
use crate::domain::token::Severity;
use crate::storage::Db;
use serde_json::json;

pub struct Outcome {
    pub success: bool,
    pub detail: String,
    pub bytes_sent: usize,
}

pub fn host_of(url: &str) -> String {
    reqwest::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_string()))
        .unwrap_or_else(|| "invalid url".into())
}

pub async fn send(alert: &Alert, sentence: &str, path: Option<&str>, url: &str, client: &reqwest::Client) -> Outcome {
    let payload = if url.contains("discord.com/api/webhooks") || url.contains("discordapp.com/api/webhooks") {
        discord_payload(alert, sentence, path)
    } else if url.contains("hooks.slack.com") {
        slack_payload(alert, sentence, path)
    } else {
        let mut v = serde_json::to_value(alert).unwrap_or_default();
        v["summary"] = json!(sentence);
        v["token_path"] = json!(path);
        v
    };
    let body = serde_json::to_vec(&payload).unwrap_or_default();
    let bytes_sent = body.len();

    let host = host_of(url);
    match client
        .post(url)
        .header("Content-Type", "application/json")
        .timeout(std::time::Duration::from_secs(10))
        .body(body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => {
            tracing::info!("Webhook delivered to {host}: {}", r.status());
            Outcome { success: true, detail: format!("{} {}", r.status().as_u16(), host), bytes_sent }
        }
        Ok(r) => {
            let status = r.status();
            tracing::warn!("Webhook {host} returned {status}");
            Outcome { success: false, detail: format!("{host} answered {status}"), bytes_sent }
        }
        Err(e) => {
            tracing::warn!("Webhook {host} failed: {e}");
            let reason = if e.is_timeout() {
                "timed out after 10 s".to_string()
            } else if e.is_connect() {
                "could not connect".to_string()
            } else {
                e.to_string()
            };
            Outcome { success: false, detail: format!("{host}: {reason}"), bytes_sent }
        }
    }
}

pub async fn record_audit(db: &Db, url: &str, purpose: &str, outcome: &Outcome) {
    let _ = sqlx::query(
        "INSERT INTO network_audit (at, destination, purpose, success, bytes_sent) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
        time::OffsetDateTime::now_utc()
            .format(&time::format_description::well_known::Rfc3339)
            .unwrap_or_default(),
    )
    .bind(host_of(url))
    .bind(purpose)
    .bind(outcome.success as i64)
    .bind(outcome.bytes_sent as i64)
    .execute(db)
    .await;
}

fn severity_word(s: &Severity) -> &'static str {
    match s {
        Severity::Critical => "Critical",
        Severity::Warn => "Warn",
        Severity::Info => "Info",
    }
}

fn discord_payload(alert: &Alert, sentence: &str, path: Option<&str>) -> serde_json::Value {
    let color: u32 = match alert.severity {
        Severity::Critical => 0xF2555A,
        Severity::Warn => 0xF0B43C,
        Severity::Info => 0x7FA6B8,
    };
    let kind = format!("{:?}", alert.event_kind).to_lowercase();
    let test_tag = if alert.is_test { " (test)" } else { "" };
    let cmdline = alert
        .process_info
        .as_ref()
        .and_then(|p| p.cmdline.as_deref())
        .unwrap_or("not captured");
    let pid = alert
        .process_info
        .as_ref()
        .and_then(|p| p.pid)
        .map(|p| p.to_string())
        .unwrap_or_else(|| "?".into());

    json!({
        "embeds": [{
            "title": format!("{sentence}{test_tag}"),
            "description": path.map(|p| format!("`{p}`")).unwrap_or_default(),
            "color": color,
            "fields": [
                { "name": "Severity", "value": severity_word(&alert.severity), "inline": true },
                { "name": "Event", "value": kind, "inline": true },
                { "name": "PID", "value": pid, "inline": true },
                { "name": "Command", "value": format!("`{cmdline}`"), "inline": false },
            ],
            "footer": { "text": format!("ZHoneyPot alert {}", alert.id) },
            "timestamp": alert.triggered_at.format(&time::format_description::well_known::Rfc3339).unwrap_or_default(),
        }]
    })
}

fn slack_payload(alert: &Alert, sentence: &str, path: Option<&str>) -> serde_json::Value {
    let test_tag = if alert.is_test { " (test)" } else { "" };
    let path = path.map(|p| format!(" `{p}`")).unwrap_or_default();
    json!({
        "text": format!("*{}*: {sentence}{test_tag}{path}", severity_word(&alert.severity))
    })
}
