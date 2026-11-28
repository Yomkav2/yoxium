use crate::models::{Config, Track};
use std::fs;
use tauri::{AppHandle, Manager};

fn config_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("config.json"))
}

fn data_path(app: &AppHandle, name: &str) -> Option<std::path::PathBuf> {
    Some(app.path().app_data_dir().ok()?.join(name))
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct YoxiumSession {
    pub token: String,
    pub user: Option<crate::yoxium_premium::YoxiumAccount>,
}

pub fn load(app: &AppHandle) -> Config {
    let Some(path) = config_path(app) else {
        return Config::default();
    };
    let mut cfg: Config = match fs::read_to_string(&path) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_default(),
        Err(_) => Config::default(),
    };

    // Recover Discord / YOXI HUB session if lost from config.json
    if cfg.yoxium_token.is_none() {
        if let Some(session) = load_json::<YoxiumSession>(app, "yoxium_session.json") {
            cfg.yoxium_token = Some(session.token);
            if cfg.yoxium_user.is_none() {
                cfg.yoxium_user = session.user;
            }
        }
    }

    cfg
}

pub fn save(app: &AppHandle, config: &Config) -> Result<(), String> {
    let Some(path) = config_path(app) else {
        return Err("no config dir".into());
    };
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let raw = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    fs::write(&path, raw).map_err(|e| e.to_string())
}

// ── Local JSON documents (liked tracks, albums, pinned) ──────────────

pub fn load_json<T: serde::de::DeserializeOwned>(app: &AppHandle, name: &str) -> Option<T> {
    let path = data_path(app, name)?;
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn save_json<T: serde::Serialize>(app: &AppHandle, name: &str, value: &T) -> Result<(), String> {
    let Some(path) = data_path(app, name) else {
        return Err("no data dir".into());
    };
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let raw = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    fs::write(&path, raw).map_err(|e| e.to_string())
}

pub fn load_local_liked(app: &AppHandle) -> Vec<Track> {
    load_json(app, "liked_local.json").unwrap_or_default()
}

pub fn save_local_liked(app: &AppHandle, tracks: &[Track]) -> Result<(), String> {
    save_json(app, "liked_local.json", &tracks)
}
