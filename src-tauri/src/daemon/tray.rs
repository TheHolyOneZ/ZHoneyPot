use crate::storage::Db;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{TrayIcon, TrayIconBuilder},
    AppHandle, Manager, Runtime,
};

pub const TRAY_ID: &str = "main";
const IDLE_TOOLTIP: &str = "ZHoneyPot is watching your tokens";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<TrayIcon<R>> {
    let open = MenuItem::with_id(app, "open", "Open ZHoneyPot", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit and stop watching", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(true)
        .tooltip(IDLE_TOOLTIP)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
            "quit" => app.exit(0),
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)
}

pub async fn refresh<R: Runtime>(app: &AppHandle<R>, db: &Db) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else { return };
    let settings = crate::storage::settings_repo::load(db).await.unwrap_or_default();

    let text = if settings.notifications.tray_enabled {
        let unreviewed: i64 = sqlx::query_as::<_, (i64,)>(
            "SELECT COUNT(*) FROM alerts WHERE acknowledged = 0 AND is_test = 0",
        )
        .fetch_one(db)
        .await
        .map(|(n,)| n)
        .unwrap_or(0);
        match unreviewed {
            0 => IDLE_TOOLTIP.to_string(),
            1 => "ZHoneyPot: 1 unreviewed alert".to_string(),
            n => format!("ZHoneyPot: {n} unreviewed alerts"),
        }
    } else {
        IDLE_TOOLTIP.to_string()
    };

    let _ = tray.set_tooltip(Some(text.as_str()));
}
