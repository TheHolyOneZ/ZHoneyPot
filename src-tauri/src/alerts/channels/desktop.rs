use crate::domain::alert::Alert;
use crate::domain::token::Severity;

pub fn send(alert: &Alert, summary: &str, body: &str) {
    let title = if alert.is_test {
        format!("Test alert: {summary}")
    } else {
        summary.to_string()
    };

    let urgency = match (alert.is_test, &alert.severity) {
        (true, _) | (_, Severity::Info) => notify_rust::Urgency::Low,
        (_, Severity::Warn) => notify_rust::Urgency::Normal,
        (_, Severity::Critical) => notify_rust::Urgency::Critical,
    };

    if let Err(e) = notify_rust::Notification::new()
        .appname("ZHoneyPot")
        .summary(&title)
        .body(body)
        .urgency(urgency)
        .show()
    {
        tracing::warn!("Desktop notification failed: {e}");
    }
}
