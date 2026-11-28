use std::io::Read;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;
use serde::{Deserialize, Serialize};
use crate::models::{LyricLine, RobloxConfig};
use tauri::Manager;
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxAppearance {
    style: String,
    glass_opacity: f32,
    dynamic_opacity: f32,
    glass_blur: f32,
}

impl RobloxAppearance {
    fn from_config(config: &crate::models::Config) -> Self {
        let style = match config.bg_style.as_deref() { Some("glass") => "glass", Some("dynamic") => "dynamic", _ => "default" };
        let opacity = |value: Option<f32>, fallback: f32| value.filter(|v| v.is_finite()).unwrap_or(fallback).clamp(0.0, 1.0);
        Self { style: style.into(), glass_opacity: opacity(config.glass_opacity, 0.4), dynamic_opacity: opacity(config.dynamic_opacity, 0.55), glass_blur: config.glass_blur.filter(|v| v.is_finite()).unwrap_or(20.0).clamp(0.0, 40.0) }
    }
}

fn roblox_appearance() -> RobloxAppearance {
    APP_HANDLE.get().and_then(|app| app.try_state::<crate::AppState>())
        .map(|state| RobloxAppearance::from_config(&state.config.lock().unwrap()))
        .unwrap_or_else(|| RobloxAppearance::from_config(&crate::models::Config::default()))
}

// Only expose the Roblox appearance settings; never serialize the app config
// (which includes account credentials) through the local HTTP API.
fn roblox_config() -> RobloxConfig {
    game_config(false)
}

fn public_game_config(config: &crate::models::Config, minecraft: bool) -> RobloxConfig {
    let mut settings = if minecraft { config.minecraft.clone() } else { config.roblox.clone() };
    if settings.use_accent_for_text {
        let accent = config.accent_color.as_deref().unwrap_or("#e12d2d");
        settings.text_color = accent.into();
        settings.lyrics_color = accent.into();
    }
    if minecraft {
        settings.island_position = "top".into();
        settings.island_x = 0.5;
    }
    settings
}

fn game_config(minecraft: bool) -> RobloxConfig {
    APP_HANDLE.get()
        .and_then(|app| app.try_state::<crate::AppState>())
        .map(|state| {
            let config = state.config.lock().unwrap();
            public_game_config(&config, minecraft)
        })
        .unwrap_or_else(|| public_game_config(&crate::models::Config::default(), minecraft))
}

static ROBLOX_SEEN: Mutex<Option<Instant>> = Mutex::new(None);
static MINECRAFT_SEEN: Mutex<Option<Instant>> = Mutex::new(None);
static POSITION_REVISION: AtomicU64 = AtomicU64::new(0);
static SESSION_ID: OnceLock<String> = OnceLock::new();

fn session_id() -> String {
    SESSION_ID.get_or_init(|| format!("{}-{:?}", std::process::id(), std::time::SystemTime::now())).clone()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSyncStatus {
    connected: bool,
    minecraft_connected: bool,
    position_revision: u64,
    island_position: String,
    island_x: f32,
    island_y: f32,
}

pub fn game_sync_status() -> GameSyncStatus {
    let connected = ROBLOX_SEEN.lock().unwrap().map(|seen| seen.elapsed().as_secs_f64() < 3.0).unwrap_or(false);
    let settings = roblox_config();
    let minecraft_connected = MINECRAFT_SEEN.lock().unwrap().map(|seen| seen.elapsed().as_secs_f64() < 3.0).unwrap_or(false);
    GameSyncStatus { connected, minecraft_connected, position_revision: POSITION_REVISION.load(Ordering::Acquire), island_position: settings.island_position, island_x: settings.island_x, island_y: settings.island_y }
}

/// Payload received from frontend via Tauri IPC command `api_sync_playback`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackSyncPayload {
    #[serde(default)]
    pub is_wave: bool,
    #[serde(default)]
    pub wave_label: String,
    #[serde(default)]
    pub liked: bool,
    #[serde(default)]
    pub can_like: bool,
    pub playing: bool,
    pub track_id: Option<String>,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub cover: Option<String>,
    pub duration: f64,
    pub position: f64,
    pub synced: bool,
    pub lines: Option<Vec<LyricLine>>,
}

#[derive(Debug, Clone)]
struct PlaybackStateInternal {
    payload: PlaybackSyncPayload,
    updated_at: Instant,
}

static PLAYBACK_STATE: OnceLock<Mutex<PlaybackStateInternal>> = OnceLock::new();
static APP_HANDLE: OnceLock<tauri::AppHandle> = OnceLock::new();

fn state_slot() -> &'static Mutex<PlaybackStateInternal> {
    PLAYBACK_STATE.get_or_init(|| {
        Mutex::new(PlaybackStateInternal {
            payload: PlaybackSyncPayload::default(),
            updated_at: Instant::now(),
        })
    })
}

/// Updates the current playback snapshot stored in memory.
pub fn update_playback_state(payload: PlaybackSyncPayload) {
    let mut lock = state_slot().lock().unwrap();
    lock.payload = payload;
    lock.updated_at = Instant::now();
}

/// JSON payload returned on GET /api/current and GET /current.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentResponse {
    pub appearance: RobloxAppearance,
    pub is_wave: bool,
    pub wave_label: String,
    pub liked: bool,
    pub can_like: bool,
    pub session_id: String,
    pub roblox: RobloxConfig,
    pub minecraft: RobloxConfig,
    pub playing: bool,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub cover: Option<String>,
    pub duration: f64,
    pub position: f64,
    pub synced: bool,
    pub current_line: String,
    pub lines: Vec<LyricLine>,
}

/// Starts the local HTTP API daemon on 127.0.0.1:4545 in a background thread.
pub fn start(app: tauri::AppHandle) {
    let _ = APP_HANDLE.set(app);
    std::thread::spawn(|| {
        let server = match tiny_http::Server::http("127.0.0.1:4545") {
            Ok(s) => s,
            Err(e) => {
                log::warn!("api_server: failed to bind 127.0.0.1:4545: {e}");
                return;
            }
        };
        log::info!("api_server: listening on http://127.0.0.1:4545");
        let server = Arc::new(server);

        loop {
            match server.recv() {
                Ok(request) => {
                    std::thread::spawn(move || {
                        let _ = handle_request(request);
                    });
                }
                Err(_) => break,
            }
        }
    });
}

fn json_response(json_bytes: Vec<u8>) -> tiny_http::Response<Box<dyn Read + Send>> {
    let len = json_bytes.len();
    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes("Cache-Control", "no-store").unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, POST, OPTIONS"[..]).unwrap(),
        ],
        Box::new(std::io::Cursor::new(json_bytes)),
        Some(len),
        None,
    )
}

fn can_dislike_track(current: &PlaybackSyncPayload, track_id: &str) -> bool {
    current.is_wave && !track_id.is_empty() && current.track_id.as_deref() == Some(track_id)
}

fn handle_request(mut request: tiny_http::Request) -> Result<(), std::io::Error> {
    let url = request.url().to_string();
    let method = request.method().clone();

    // CORS preflight
    if method == tiny_http::Method::Options {
        let resp = tiny_http::Response::new(
            tiny_http::StatusCode(204),
            vec![
                tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
                tiny_http::Header::from_bytes(&b"Access-Control-Allow-Methods"[..], &b"GET, POST, OPTIONS"[..]).unwrap(),
                tiny_http::Header::from_bytes(&b"Access-Control-Allow-Headers"[..], &b"*"[..]).unwrap(),
            ],
            Box::new(std::io::Cursor::new(Vec::new())),
            Some(0),
            None,
        );
        return request.respond(resp);
    }

    if method == tiny_http::Method::Get && url.split('?').next() == Some("/api/roblox/config") {
        return request.respond(json_response(serde_json::to_vec(&roblox_config())?));
    }
    if method == tiny_http::Method::Get && url.split('?').next() == Some("/api/minecraft/config") {
        return request.respond(json_response(serde_json::to_vec(&game_config(true))?));
    }

    if method == tiny_http::Method::Post && url.split('?').next() == Some("/api/roblox/position") {
        #[derive(Deserialize)]
        struct Position { x: f32, y: f32 }
        let mut body = String::new();
        request.as_reader().take(1024).read_to_string(&mut body)?;
        let position = serde_json::from_str::<Position>(&body).ok().filter(|p| p.x.is_finite() && p.y.is_finite());
        if let (Some(position), Some(state)) = (position, APP_HANDLE.get().and_then(|app| app.try_state::<crate::AppState>())) {
            let mut config = state.config.lock().unwrap();
            config.roblox.island_position = "custom".into();
            config.roblox.island_x = position.x.clamp(0.0, 1.0);
            config.roblox.island_y = position.y.clamp(0.0, 1.0);
            let result = crate::config::save(APP_HANDLE.get().unwrap(), &config);
            if result.is_ok() {
                POSITION_REVISION.fetch_add(1, Ordering::Release);
                use tauri::Emitter;
                let _ = APP_HANDLE.get().unwrap().emit("roblox_position_changed", serde_json::json!({ "islandX": config.roblox.island_x, "islandY": config.roblox.island_y }));
                return request.respond(json_response(br#"{"ok":true}"#.to_vec()));
            }
        }
        return request.respond(tiny_http::Response::from_string("invalid position").with_status_code(400));
    }

    // Playback control routes: /api/toggle, /api/next, /api/prev
    if method == tiny_http::Method::Post && url.split('?').next() == Some("/api/like") {
        #[derive(Clone, Deserialize, Serialize)]
        #[serde(rename_all = "camelCase")]
        struct LikeAction { track_id: String, liked: bool }
        let mut body = String::new();
        request.as_reader().take(1024).read_to_string(&mut body)?;
        let action = serde_json::from_str::<LikeAction>(&body).ok();
        if let Some(action) = action {
            let current = state_slot().lock().unwrap().payload.clone();
            if !current.can_like || current.track_id.as_deref() != Some(action.track_id.as_str()) {
                return request.respond(json_response(br#"{"ok":false}"#.to_vec()).with_status_code(409));
            }
            if let Some(app) = APP_HANDLE.get() {
                use tauri::Emitter;
                if app.emit("player_like", action).is_ok() {
                    return request.respond(json_response(br#"{"ok":true}"#.to_vec()));
                }
            }
        }
        return request.respond(json_response(br#"{"ok":false}"#.to_vec()).with_status_code(400));
    }

    if method == tiny_http::Method::Post && url.split('?').next() == Some("/api/dislike") {
        #[derive(Clone, Deserialize, Serialize)]
        #[serde(rename_all = "camelCase")]
        struct DislikeAction { track_id: String }
        let mut body = String::new();
        request.as_reader().take(1024).read_to_string(&mut body)?;
        if let Ok(action) = serde_json::from_str::<DislikeAction>(&body) {
            let current = state_slot().lock().unwrap().payload.clone();
            if !can_dislike_track(&current, &action.track_id) {
                return request.respond(json_response(br#"{"ok":false}"#.to_vec()).with_status_code(409));
            }
            if let Some(app) = APP_HANDLE.get() {
                use tauri::Emitter;
                if app.emit("player_dislike", action).is_ok() {
                    return request.respond(json_response(br#"{"ok":true}"#.to_vec()));
                }
            }
        }
        return request.respond(json_response(br#"{"ok":false}"#.to_vec()).with_status_code(400));
    }

    if url.starts_with("/api/toggle") || url.starts_with("/api/action/toggle") {
        if let Some(app) = APP_HANDLE.get() {
            use tauri::Emitter;
            let _ = app.emit("player_action", "toggle");
        }
        return request.respond(json_response(br#"{"ok":true,"action":"toggle"}"#.to_vec()));
    }
    if url.starts_with("/api/next") || url.starts_with("/api/action/next") {
        if let Some(app) = APP_HANDLE.get() {
            use tauri::Emitter;
            let _ = app.emit("player_action", "next");
        }
        return request.respond(json_response(br#"{"ok":true,"action":"next"}"#.to_vec()));
    }
    if url.starts_with("/api/prev") || url.starts_with("/api/action/prev") {
        if let Some(app) = APP_HANDLE.get() {
            use tauri::Emitter;
            let _ = app.emit("player_action", "prev");
        }
        return request.respond(json_response(br#"{"ok":true,"action":"prev"}"#.to_vec()));
    }

    if url.starts_with("/api/current") || url.starts_with("/current") {
        if url.split('?').nth(1).unwrap_or("").split('&').any(|part| part == "client=roblox") {
            *ROBLOX_SEEN.lock().unwrap() = Some(Instant::now());
        }
        if url.split('?').nth(1).unwrap_or("").split('&').any(|part| part == "client=minecraft") {
            *MINECRAFT_SEEN.lock().unwrap() = Some(Instant::now());
        }
        let (payload, updated_at) = {
            let lock = state_slot().lock().unwrap();
            (lock.payload.clone(), lock.updated_at)
        };

        let now = Instant::now();
        let real_pos = if payload.playing {
            let elapsed = now.duration_since(updated_at).as_secs_f64();
            let p = payload.position + elapsed;
            if payload.duration > 0.0 {
                p.min(payload.duration)
            } else {
                p
            }
        } else {
            payload.position
        };

        let lines = payload.lines.unwrap_or_default();
        let current_line = active_lyric_line(payload.playing, payload.synced, &lines, real_pos);


        let response_data = CurrentResponse {
            appearance: roblox_appearance(),
            is_wave: payload.is_wave,
            wave_label: payload.wave_label,
            liked: payload.liked,
            can_like: payload.can_like,
            session_id: session_id(),
            roblox: roblox_config(),
            minecraft: game_config(true),
            playing: payload.playing,
            track_id: payload.track_id.unwrap_or_default(),
            title: payload.title.unwrap_or_default(),
            artist: payload.artist.unwrap_or_default(),
            album: payload.album,
            cover: payload.cover,
            duration: payload.duration,
            position: (real_pos * 100.0).round() / 100.0,
            synced: payload.synced,
            current_line,
            lines,
        };

        let json_bytes = match serde_json::to_vec(&response_data) {
            Ok(b) => b,
            Err(_) => b"{}".to_vec(),
        };
        let len = json_bytes.len();

        let resp: tiny_http::Response<Box<dyn Read + Send>> = tiny_http::Response::new(
            tiny_http::StatusCode(200),
            vec![
                tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes("Cache-Control", "no-store").unwrap(),
                tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
            ],
            Box::new(std::io::Cursor::new(json_bytes)),
            Some(len),
            None,
        );
        request.respond(resp)
    } else {
        let not_found = b"not found\n";
        let resp: tiny_http::Response<Box<dyn Read + Send>> = tiny_http::Response::new(
            tiny_http::StatusCode(404),
            vec![
                tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/plain"[..]).unwrap(),
                tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
            ],
            Box::new(std::io::Cursor::new(not_found.to_vec())),
            Some(not_found.len()),
            None,
        );
        request.respond(resp)
    }
}

fn active_lyric_line(playing: bool, synced: bool, lines: &[LyricLine], position: f64) -> String {
    if !playing || !synced { return String::new(); }
    lines.iter().rev()
        .find(|l| l.time.is_finite() && l.time >= 0.0 && l.time <= position + 0.12)
        .map(|l| l.text.clone()).unwrap_or_default()
}

#[cfg(test)]
mod game_sync_tests {
    use super::*;

    #[test]
    fn minecraft_profile_is_independent_and_public() {
        let mut config = crate::models::Config::default();
        config.yandex_token = Some("private-token".into());
        config.roblox.text_color = "#123456".into();
        config.minecraft.text_color = "#abcdef".into();
        config.minecraft.island_position = "bottom".into();
        config.minecraft.island_scale = 1.5;
        assert_eq!(public_game_config(&config, false).text_color, "#123456");
        let minecraft = public_game_config(&config, true);
        assert_eq!(minecraft.text_color, "#abcdef");
        assert_eq!(minecraft.island_position, "top");
        assert!(!serde_json::to_string(&minecraft).unwrap().contains("private-token"));
        config.minecraft.use_accent_for_text = true;
        config.accent_color = Some("#654321".into());
        assert_eq!(public_game_config(&config, true).text_color, "#654321");
        let restored: crate::models::Config = serde_json::from_str(&serde_json::to_string(&config).unwrap()).unwrap();
        assert_eq!(restored.minecraft.text_color, "#abcdef");
        assert_eq!(restored.minecraft.island_scale, 1.5);
        assert_eq!(restored.roblox.text_color, "#123456");
        let legacy: crate::models::Config = serde_json::from_str(r##"{"roblox":{"textColor":"#123456"}}"##).unwrap();
        assert_eq!(legacy.minecraft.letter_fade_time, 4.0);
        assert_eq!(legacy.minecraft.text_color, "#ffffff");
        assert_eq!(legacy.minecraft.island_scale, 1.0);
    }

    #[test]
    fn public_appearance_follows_global_settings_without_account_data() {
        let mut config = crate::models::Config::default();
        config.yandex_token = Some("private-account-token".into());
        config.bg_style = Some("glass".into());
        config.glass_opacity = Some(0.3);
        let glass = serde_json::to_value(RobloxAppearance::from_config(&config)).unwrap();
        assert_eq!(glass["style"], "glass");
        assert!((glass["glassOpacity"].as_f64().unwrap() - 0.3).abs() < 0.001);
        assert_eq!(glass["glassBlur"], 20.0);
        assert!(!glass.to_string().contains("private-account-token"));
        config.bg_style = Some("dynamic".into());
        config.dynamic_opacity = Some(1.5);
        assert_eq!(RobloxAppearance::from_config(&config).dynamic_opacity, 1.0);
    }

    #[test]
    fn untimed_or_missing_lyrics_never_become_a_world_line() {
        let lines = vec![LyricLine { time: 0.0, text: "full untimed lyric\nsecond line".into() }];
        assert_eq!(active_lyric_line(true, false, &lines, 10.0), "");
        assert_eq!(active_lyric_line(true, true, &[], 10.0), "");
        let timed = vec![LyricLine { time: 12.0, text: "timed line".into() }];
        assert_eq!(active_lyric_line(true, true, &timed, 0.0), "");
        assert_eq!(active_lyric_line(true, true, &timed, 12.0), "timed line");
        assert_eq!(active_lyric_line(false, true, &timed, 12.0), "");
    }

    #[test]
    fn old_playback_payloads_keep_wave_and_likes_disabled() {
        let payload: PlaybackSyncPayload = serde_json::from_str(r#"{"playing":false,"trackId":null,"title":null,"artist":null,"album":null,"cover":null,"duration":0,"position":0,"synced":false,"lines":null}"#).unwrap();
        assert!(!payload.is_wave);
        assert!(!payload.can_like);
        assert!(!payload.liked);
    }
}

#[cfg(test)]
mod dislike_tests {
    #[test]
    fn only_the_displayed_wave_track_can_be_disliked() {
        let mut current = super::PlaybackSyncPayload::default();
        current.is_wave = true; current.track_id = Some("yandex:42".into());
        assert!(super::can_dislike_track(&current, "yandex:42"));
        assert!(!super::can_dislike_track(&current, "yandex:41"));
        assert!(!super::can_dislike_track(&current, "soundcloud:42"));
        assert!(!super::can_dislike_track(&current, ""));
        current.is_wave = false;
        assert!(!super::can_dislike_track(&current, "yandex:42"));
    }
}
