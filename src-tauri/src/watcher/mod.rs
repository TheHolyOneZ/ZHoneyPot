pub mod classifier;
pub mod engine;

use std::path::PathBuf;

pub enum WatchCmd {
    Add(PathBuf),
    Remove(PathBuf),
    Rewatch(PathBuf),
}

pub struct WatcherRegistrar(pub std::sync::mpsc::Sender<WatchCmd>);

impl WatcherRegistrar {
    pub fn add(&self, path: impl Into<PathBuf>) {
        let _ = self.0.send(WatchCmd::Add(path.into()));
    }

    pub fn remove(&self, path: impl Into<PathBuf>) {
        let _ = self.0.send(WatchCmd::Remove(path.into()));
    }
}

pub struct AlertSender(pub tokio::sync::mpsc::Sender<crate::domain::alert::Alert>);

#[derive(Clone, Default)]
pub struct WatchMuter(
    pub std::sync::Arc<std::sync::Mutex<std::collections::HashMap<String, std::time::Instant>>>,
);

impl WatchMuter {
    pub fn mute(&self, path: &str) {
        self.mute_for(path, std::time::Duration::from_secs(5));
    }

    pub fn mute_for(&self, path: &str, window: std::time::Duration) {
        if let Ok(mut map) = self.0.lock() {
            let until = std::time::Instant::now() + window;
            let entry = map.entry(path.to_string()).or_insert(until);
            if *entry < until {
                *entry = until;
            }
        }
    }

    pub fn is_muted(&self, path: &str) -> bool {
        if let Ok(mut map) = self.0.lock() {
            let now = std::time::Instant::now();
            map.retain(|_, until| *until > now);
            return map.keys().any(|p| path == p.as_str() || path.starts_with(&format!("{p}/")));
        }
        false
    }
}
