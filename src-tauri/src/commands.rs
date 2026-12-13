use crate::{
    config, lyrics, models::*, providers::yandex::Yandex, rpc::RpcHandle, AppState,
};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};

const YANDEX_CLIENT_ID: &str = "23cabbbdc6cd418abb4b39c32c41195d";
const YANDEX_CLIENT_SECRET: &str = "53bc75238f0c4d08a118e51fe9203300";
const YANDEX_OAUTH_BASE: &str = "https://oauth.yandex.ru";

#[tauri::command]
pub fn copy_track_title(app: AppHandle, track: Track) -> Result<(), String> {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard().write_text(format!("{} — {}", track.title, track.artist)).map_err(|e| e.to_string())
}

fn connected_yandex(state: &AppState) -> Result<Yandex, String> {
    state
        .ya
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "yandex_not_connected".to_string())
}

#[tauri::command]
pub fn get_config(state: State<'_, AppState>) -> Config {
    state.config.lock().unwrap().clone()
}

#[tauri::command]
pub async fn artwork_dominant_color(state: State<'_, AppState>, url: String) -> Result<String, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|_| "invalid_artwork_url")?;
    let host = parsed.host_str().ok_or("invalid_artwork_url")?;
    if parsed.scheme() != "https" || host.parse::<std::net::IpAddr>().is_ok() || !host.contains('.') || host == "localhost" {
        return Err("invalid_artwork_url".into());
    }
    let response = state.http.get(parsed).send().await.map_err(|e| e.to_string())?;
    if !response.status().is_success() { return Err(format!("artwork_http_{}", response.status())); }
    if response.content_length().is_some_and(|length| length > 8 * 1024 * 1024) { return Err("artwork_too_large".into()); }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > 8 * 1024 * 1024 { return Err("artwork_too_large".into()); }
    let bitmap = image::load_from_memory(&bytes).map_err(|_| "invalid_artwork_image")?.thumbnail(32, 32).to_rgb8();
    let (mut r, mut g, mut b, mut count) = (0u64, 0u64, 0u64, 0u64);
    for pixel in bitmap.pixels() {
        let [red, green, blue] = pixel.0;
        let brightness = (u16::from(red) + u16::from(green) + u16::from(blue)) / 3;
        if brightness < 20 || brightness > 240 { continue; }
        r += u64::from(red); g += u64::from(green); b += u64::from(blue); count += 1;
    }
    if count == 0 { return Ok("#e12d2d".into()); }
    Ok(format!("#{:02x}{:02x}{:02x}", r/count, g/count, b/count))
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.request_restart();
}

fn yandex_client(state: &AppState) -> reqwest::Client {
    let cfg = state.config.lock().unwrap();
    crate::yandex_http(&cfg)
}

#[tauri::command]
pub fn save_config(app: AppHandle, state: State<'_, AppState>, config: Config) -> Result<(), String> {
    let mut guard = state.config.lock().unwrap();
    let mut merged = config;
    // These credentials are owned by validated login/logout commands.
    merged.soundcloud_token = guard.soundcloud_token.clone();
    merged.soundcloud_user = guard.soundcloud_user.clone();
    merged.yandex_token = guard.yandex_token.clone();
    // Login/logout own this session. A delayed settings save cannot restore
    // expired credentials or overwrite a newly completed login.
    merged.yoxium_token = guard.yoxium_token.clone();
    merged.yoxium_user = guard.yoxium_user.clone();
    // Provider login/logout own the verified token, including cookie exchanges.
    // A stale settings snapshot must never replace it with raw input or null.
    merged.spotify_token = guard.spotify_token.clone();
    merged.spotify_user = guard.spotify_user.clone();
    merged.spotify_client_token = guard.spotify_client_token.clone();
    merged.deezer_arl = guard.deezer_arl.clone();
    merged.deezer_user = guard.deezer_user.clone();
    merged.vk_cookie = guard.vk_cookie.clone();
    merged.vk_user_id = guard.vk_user_id;
    merged.vk_user = guard.vk_user.clone();
    merged.ytmusic_cookie = guard.ytmusic_cookie.clone();

    let direct_changed = merged.yandex_direct != guard.yandex_direct;
    if direct_changed {
        if let Some(token) = guard.yandex_token.clone() {
            let ya_http = crate::yandex_http(&merged);
            *state.ya.lock().unwrap() = Some(Yandex::new(ya_http, token));
        }
    }

    if merged.spotify_client_id != guard.spotify_client_id || merged.spotify_client_secret != guard.spotify_client_secret {
        let sp = state.spotify.clone_ref();
        let cid = merged.spotify_client_id.clone();
        let csec = merged.spotify_client_secret.clone();
        tauri::async_runtime::spawn(async move {
            sp.set_credentials(cid, csec).await;
        });
    }
    *guard = merged;
    config::save(&app, &guard)
}

#[tauri::command]
pub async fn search_tracks(
    state: State<'_, AppState>,
    provider: String,
    query: String,
    limit: Option<u32>,
    page: Option<u32>,
) -> Result<Vec<Track>, String> {
    let limit = limit.unwrap_or(24);
    let page = page.unwrap_or(0);
    match provider.as_str() {
        "soundcloud" => state.sc.search(&query, limit, page * limit).await,
        "yandex" => connected_yandex(&state)?.search(&query, limit, page).await,
        "spotify" => state.spotify.search(&query, limit, page * limit).await,
        "deezer" => state.deezer.search(&query, limit, page * limit).await,
        "ytmusic" => state.ytmusic.search(&query, limit).await,
        "vk" => state.vk.search(&query, limit, page * limit).await,
        other => Err(format!("unknown provider: {other}")),
    }
}

/// Resolves a track to a loopback-proxied URL the webview `<audio>` can play.
fn stream_url_for_direct(port: u16, direct: &str) -> String {
    if std::path::Path::new(direct).is_absolute() || direct.starts_with("file://") {
        let local_path = direct.strip_prefix("file://").unwrap_or(direct);
        format!(
            "http://127.0.0.1:{port}/local/{}",
            crate::media_server::encode_ref(local_path)
        )
    } else {
        format!(
            "http://127.0.0.1:{port}/p/{}",
            crate::media_server::encode_ref(direct)
        )
    }
}

async fn resolve_matched_stream(state: &AppState, track: &Track) -> Result<String, String> {
    let title = track.title.clone();
    let artist = track.artist.clone();
    let query = format!("{artist} {title}");

    let clean_title = title
        .split('(')
        .next()
        .unwrap_or(&title)
        .split('[')
        .next()
        .unwrap_or(&title)
        .split(" - ")
        .next()
        .unwrap_or(&title)
        .trim();
    let fallback_query = format!("{artist} {clean_title}");

    // 1. Try SoundCloud with original query
    if let Ok(sc_tracks) = state.sc.search(&query, 5, 0).await {
        for sc_track in sc_tracks {
            if let Ok(direct) = state.sc.resolve(&sc_track.stream_ref).await {
                return Ok(direct);
            }
        }
    }

    // 2. Try SoundCloud with cleaned title if different
    if fallback_query != query {
        if let Ok(sc_tracks) = state.sc.search(&fallback_query, 5, 0).await {
            for sc_track in sc_tracks {
                if let Ok(direct) = state.sc.resolve(&sc_track.stream_ref).await {
                    return Ok(direct);
                }
            }
        }
    }

    // 3. Fallback to Yandex Music if SoundCloud match fails
    if let Ok(ya) = connected_yandex(state) {
        if let Ok(ya_tracks) = ya.search(&query, 5, 0).await {
            for ya_track in ya_tracks {
                if let Ok(direct) = ya.resolve_download(&ya_track.id).await {
                    return Ok(direct);
                }
            }
        }
        if fallback_query != query {
            if let Ok(ya_tracks) = ya.search(&fallback_query, 5, 0).await {
                for ya_track in ya_tracks {
                    if let Ok(direct) = ya.resolve_download(&ya_track.id).await {
                        return Ok(direct);
                    }
                }
            }
        }
    }

    // 4. Fallback to preview URL if present
    if let Some(preview) = track
        .stream_ref
        .get("previewUrl")
        .or_else(|| track.stream_ref.get("preview"))
        .and_then(|v| v.as_str())
    {
        if !preview.is_empty() {
            return Ok(preview.to_string());
        }
    }

    Err(format!("{}: could not resolve audio stream for track", track.provider))
}

async fn resolve_direct(state: &AppState, track: &Track) -> Result<String, String> {
    let track = crate::community::playback_track(state, track).await?;
    match track.provider.as_str() {
        "soundcloud" => state.sc.resolve(&track.stream_ref).await,
        "yandex" => connected_yandex(state)?.resolve_download(&track.id).await,
        "deezer" => match state.deezer.resolve_stream(&track.id, &track.stream_ref).await {
            Ok(url) => Ok(url),
            Err(_) => resolve_matched_stream(state, &track).await,
        },
        "ytmusic" => match state.ytmusic.resolve_stream_url(&track.id).await {
            Ok(url) => Ok(url),
            Err(_) => resolve_matched_stream(state, &track).await,
        },
        "vk" => state.vk.resolve_stream(&track.stream_ref, &state.sc).await,
        "spotify" => resolve_matched_stream(state, &track).await,
        other => Err(format!("unknown provider: {other}")),
    }
}

/// The local media server streams from the CDN with Range support.
#[tauri::command]
pub async fn resolve_stream(state: State<'_, AppState>, track: Track) -> Result<String, String> {
    let track = crate::community::playback_track(&state, &track).await?;
    if track.provider == "local" {
        let local_path = track
            .stream_ref
            .get("localPath")
            .and_then(|v| v.as_str())
            .ok_or("local track has no localPath")?;
        return Ok(format!(
            "http://127.0.0.1:{}/local/{}",
            state.media_port,
            crate::media_server::encode_ref(local_path)
        ));
    }

    let direct = resolve_direct(&state, &track).await?;
    Ok(stream_url_for_direct(state.media_port, &direct))
}

#[tauri::command]
pub async fn get_lyrics(
    state: State<'_, AppState>,
    track: Track,
) -> Result<Option<Lyrics>, String> {
    let ya = state.ya.lock().unwrap().clone();
    Ok(lyrics::fetch_lyrics(&state.http, &track, ya.as_ref()).await)
}

#[tauri::command]
pub async fn home_feed(state: State<'_, AppState>, widgets: Option<Vec<HomeWidget>>) -> Result<HomeFeed, String> {
    let mut cfg = state.config.lock().unwrap().clone();
    if let Some(widgets) = widgets { cfg.home_widgets = Some(widgets); }
    let enabled = |kind: &str| cfg.home_widgets.as_ref().map(|widgets| widgets.iter().any(|widget| widget.kind == kind)).unwrap_or(true);
    let want_playlists = enabled("playlists") || enabled("playlist");
    let want_yandex = enabled("liked") || want_playlists;
    let want_chart = enabled("chart") && (cfg.home_widgets.is_some() || cfg.soundcloud_charts_enabled);
    let want_stream = enabled("stream") && (cfg.home_widgets.is_some() || cfg.soundcloud_stream_enabled);
    let chart_limit = cfg.home_widgets.as_ref().and_then(|widgets| widgets.iter().filter(|widget| widget.kind == "chart").map(|widget| widget.limit).max()).unwrap_or(14).clamp(1,40) as u32;
    let ya = state.ya.lock().unwrap().clone();
    let yandex_future = async { if want_yandex { match &ya { Some(y) => y.home().await.ok(), None => None } } else { None } };
    let chart_future = async { if want_chart { state.sc.chart(chart_limit).await.ok() } else { None } };
    let playlists_future = async {
        if !want_playlists { return None; }
        if let Some(token) = &cfg.soundcloud_token { state.sc.me_playlists(token).await.ok() }
        else if let Some(input) = &cfg.soundcloud_user {
            if let Ok(user) = state.sc.resolve_url(input).await {
                if let Some(uid) = user["id"].as_u64() { state.sc.user_playlists(uid).await.ok() } else { None }
            } else { None }
        } else { None }
    };
    let stream_future = async { if want_stream { if let Some(token) = &cfg.soundcloud_token { state.sc.me_stream(token).await.ok() } else { None } } else { None } };
    let spotify_future = async {
        if !want_playlists { return None; }
        if let Some(token) = &cfg.spotify_token {
            if state.spotify.get_user_token().await.is_none() { state.spotify.set_user_token(Some(token.clone())).await; }
            state.spotify.user_playlists().await.ok()
        } else { None }
    };
    let deezer_chart_future = async { state.deezer.chart(14).await.ok() };
    let deezer_playlists_future = async {
        if !want_playlists { return None; }
        if let Some(user) = state.deezer.get_user().await {
            state.deezer.user_playlists(user.id).await.ok()
        } else {
            None
        }
    };
    let ytmusic_sections_future = async { state.ytmusic.home_sections().await.ok() };
    let vk_audio_future = async {
        if cfg.vk_cookie.is_some() {
            state.vk.user_audio(20, 0).await.ok()
        } else {
            None
        }
    };
    let vk_playlists_future = async {
        if !want_playlists { return None; }
        if cfg.vk_cookie.is_some() {
            state.vk.user_playlists(20, 0).await.ok()
        } else {
            None
        }
    };
    let (
        yandex,
        soundcloud_chart,
        soundcloud_playlists,
        soundcloud_stream,
        spotify_playlists,
        deezer_chart,
        deezer_playlists,
        ytmusic_sections,
        vk_audio,
        vk_playlists,
    ) = tokio::join!(
        yandex_future,
        chart_future,
        playlists_future,
        stream_future,
        spotify_future,
        deezer_chart_future,
        deezer_playlists_future,
        ytmusic_sections_future,
        vk_audio_future,
        vk_playlists_future
    );

    Ok(HomeFeed {
        yandex,
        soundcloud_chart,
        soundcloud_playlists,
        soundcloud_stream,
        spotify_playlists,
        deezer_chart,
        deezer_playlists,
        vk_audio,
        vk_playlists,
        ytmusic_sections,
    })
}

#[tauri::command]
pub async fn provider_playlists(state: State<'_, AppState>, provider: String) -> Result<Vec<PlaylistMeta>, String> {
    let cfg = state.config.lock().unwrap().clone();
    match provider.as_str() {
        "yandex" => {
            let ya = connected_yandex(&state)?;
            let status = ya.account().await?;
            ya.playlists(status.uid).await
        }
        "soundcloud" => {
            if let Some(token) = cfg.soundcloud_token.as_deref() {
                state.sc.me_playlists(token).await
            } else if let Some(input) = cfg.soundcloud_user.as_deref() {
                let user = state.sc.resolve_url(input).await?;
                let uid = user["id"].as_u64().ok_or("SoundCloud user id missing")?;
                state.sc.user_playlists(uid).await
            } else { Ok(Vec::new()) }
        }
        "spotify" => {
            if state.spotify.get_user_token().await.is_none() {
                if let Some(token) = cfg.spotify_token { state.spotify.set_user_token(Some(token)).await; }
            }
            state.spotify.user_playlists().await
        }
        "deezer" => match state.deezer.get_user().await {
            Some(user) => state.deezer.user_playlists(user.id).await,
            None => Ok(Vec::new()),
        },
        "ytmusic" => state.ytmusic.user_playlists().await,
        "vk" => state.vk.user_playlists(50, 0).await,
        _ => Err("unsupported playlist provider".into()),
    }
}

#[tauri::command]
pub async fn get_artist_profile(
    state: State<'_, AppState>,
    provider: String,
    id: String,
) -> Result<ArtistProfile, String> {
    match provider.as_str() {
        "yandex" => {
            let ya = connected_yandex(&state)?;
            ya.artist_info(&id).await
        }
        "soundcloud" => {
            state.sc.artist_info(&id).await
        }
        "deezer" => {
            state.deezer.artist_info(&id).await
        }
        "ytmusic" => {
            state.ytmusic.artist_info(&id).await
        }
        "spotify" => {
            state.spotify.album_embed(&id).await.map(|pl| crate::models::ArtistProfile {
                id: id.clone(),
                provider: "spotify".into(),
                name: pl.meta.title,
                cover: pl.meta.cover,
                description: None,
                genres: Vec::new(),
                tracks_count: Some(pl.tracks.len() as u64),
                top_tracks: pl.tracks.clone(),
                albums: Vec::new(),
                all_tracks: pl.tracks,
            })
        }
        _ => Err(format!("unsupported provider: {provider}")),
    }
}

#[tauri::command]
pub async fn get_liked(state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    let ya = connected_yandex(&state)?;
    let status = ya.account().await?;
    let ids = ya.liked_track_ids(status.uid).await?;
    ya.tracks_by_ids(&ids).await
}

#[tauri::command]
pub async fn get_playlist(
    state: State<'_, AppState>,
    provider: String,
    id: String,
) -> Result<PlaylistDetail, String> {
    let mut detail = match provider.as_str() {
        "local" => state.shared_playlists.lock().unwrap().iter().find(|p| p.meta.id == id).cloned().ok_or_else(|| "share_not_found".into()),
        "yandex" => {
            let ya = connected_yandex(&state)?;
            if let Some(album_id) = id.strip_prefix("album:") {
                ya.album_with_tracks(album_id).await
            } else {
                let status = ya.account().await?;
                ya.playlist(status.uid, &id).await
            }
        }
        "soundcloud" => {
            let token = state.config.lock().unwrap().soundcloud_token.clone();
            state.sc.playlist(&id, token.as_deref()).await
        }
        "spotify" => {
            if id.starts_with("album:") {
                state.spotify.album_embed(id.trim_start_matches("album:")).await
            } else {
                state.spotify.playlist_embed(&id).await
            }
        }
        "deezer" => state.deezer.playlist(&id).await,
        "ytmusic" => state.ytmusic.playlist(&id).await,
        "vk" => state.vk.playlist(&id).await,
        other => Err(format!("unknown provider: {other}")),
    }?;
    let key = format!("{provider}:{id}");
    if let Some(order) = state.playlist_orders.lock().unwrap().get(&key).cloned() {
        let mut remaining: std::collections::HashMap<String, Track> = detail.tracks.into_iter()
            .map(|track| (format!("{}:{}", track.provider, track.id), track))
            .collect();
        let mut tracks = Vec::with_capacity(remaining.len());
        for track_key in order {
            if let Some(track) = remaining.remove(&track_key) { tracks.push(track); }
        }
        tracks.extend(remaining.into_values());
        detail.tracks = tracks;
    }
    Ok(detail)
}

#[tauri::command]
pub fn playlist_reorder_tracks(
    app: AppHandle,
    state: State<'_, AppState>,
    provider: String,
    id: String,
    track_keys: Vec<String>,
) -> Result<(), String> {
    if !matches!(provider.as_str(), "local" | "yandex" | "soundcloud" | "spotify" | "deezer" | "ytmusic" | "vk")
        || id.is_empty() || id.len() > 512 || track_keys.len() > 100_000
    {
        return Err("invalid_playlist_order".into());
    }
    let unique: std::collections::HashSet<&str> = track_keys.iter().map(String::as_str).collect();
    if unique.len() != track_keys.len() || track_keys.iter().any(|key| key.len() > 1024) {
        return Err("invalid_playlist_order".into());
    }
    let key = format!("{provider}:{id}");
    let mut orders = state.playlist_orders.lock().unwrap();
    orders.insert(key, track_keys);
    config::save_json(&app, "playlist_orders.json", &*orders)
}

#[tauri::command]
pub async fn yandex_status(state: State<'_, AppState>) -> Result<Option<YandexStatus>, String> {
    match connected_yandex(&state) {
        Ok(ya) => match ya.account().await {
            Ok(status) => Ok(Some(status)),
            Err(e) => Err(e),
        },
        Err(_) => Ok(None),
    }
}

/// Validates and stores a user-provided Yandex OAuth token.
#[tauri::command]
pub async fn yandex_login(
    app: AppHandle,
    state: State<'_, AppState>,
    token: String,
) -> Result<YandexStatus, String> {
    let token = token.trim().to_string();
    if token.is_empty() {
        return Err("empty_token".into());
    }
    let ya = Yandex::new(yandex_client(&state), token.clone());
    let status = ya.account().await.map_err(|_| "invalid_token".to_string())?;

    *state.ya.lock().unwrap() = Some(ya);
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.yandex_token = Some(token);
        config::save(&app, &cfg)?;
    }
    Ok(status)
}

#[tauri::command]
pub async fn yandex_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    *state.ya.lock().unwrap() = None;
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.yandex_token = None;
        config::save(&app, &cfg)?;
    }
    Ok(())
}

// ── Yandex OAuth Device Flow ─────────────────────────────────────────
// The official Android app's public OAuth credentials, same as used by the
// yandex-music API libraries. The user confirms a short code at ya.ru/device
// and the token arrives directly — no DevTools needed.

#[tauri::command]
pub async fn yandex_device_start(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<YandexDeviceCode, String> {
    let device_id = format!(
        "yoxium{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .subsec_nanos() as u64
            ^ std::process::id() as u64
    );
    let resp = state
        .http
        .post(format!("{YANDEX_OAUTH_BASE}/device/code"))
        .form(&[
            ("client_id", YANDEX_CLIENT_ID),
            ("device_id", device_id.as_str()),
            ("device_name", "Yoxium"),
        ])
        .send()
        .await
        .map_err(|e| format!("device code request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("device code status {}", resp.status()));
    }
    let v: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let device_code = v["device_code"]
        .as_str()
        .ok_or("no device_code in response")?
        .to_string();
    let user_code = v["user_code"]
        .as_str()
        .ok_or("no user_code in response")?
        .to_string();
    let verification_url = v["verification_url"]
        .as_str()
        .unwrap_or("https://ya.ru/device")
        .to_string();
    let interval = v["interval"].as_u64().unwrap_or(5).max(2);
    let expires_in = v["expires_in"].as_u64().unwrap_or(300);

    // Cancel any previous poll.
    if let Some(prev) = state
        .auth_cancel
        .lock()
        .unwrap()
        .replace(std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)))
    {
        prev.store(true, std::sync::atomic::Ordering::Relaxed);
    }
    let cancel = state.auth_cancel.lock().unwrap().as_ref().unwrap().clone();

    let app2 = app.clone();
    let http = state.http.clone();
    tauri::async_runtime::spawn(async move {
        poll_device_token(app2, http, device_code, interval, expires_in, cancel).await;
    });

    Ok(YandexDeviceCode {
        user_code,
        verification_url,
    })
}

#[tauri::command]
pub fn yandex_device_cancel(state: State<'_, AppState>) {
    if let Some(cancel) = state.auth_cancel.lock().unwrap().as_ref() {
        cancel.store(true, std::sync::atomic::Ordering::Relaxed);
    }
}

async fn poll_device_token(
    app: AppHandle,
    http: reqwest::Client,
    device_code: String,
    interval: u64,
    expires_in: u64,
    cancel: std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    use std::sync::atomic::Ordering;
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(expires_in);
    let mut interval = interval;
    let done: Option<Result<(), String>> = loop {
        if cancel.load(Ordering::Relaxed) {
            break Some(Err("cancelled".into()));
        }
        if std::time::Instant::now() > deadline {
            break Some(Err("expired".into()));
        }
        tokio::time::sleep(std::time::Duration::from_secs(interval)).await;
        if cancel.load(Ordering::Relaxed) {
            break Some(Err("cancelled".into()));
        }

        let resp = http
            .post(format!("{YANDEX_OAUTH_BASE}/token"))
            .form(&[
                ("grant_type", "device_code"),
                ("code", device_code.as_str()),
                ("client_id", YANDEX_CLIENT_ID),
                ("client_secret", YANDEX_CLIENT_SECRET),
            ])
            .send()
            .await;
        let Ok(resp) = resp else {
            // Network hiccup — keep polling until the deadline.
            continue;
        };
        let status = resp.status();
        let v: serde_json::Value = resp.json().await.unwrap_or_default();
        if status.is_success() {
            let token = v["access_token"].as_str().unwrap_or("").to_string();
            if token.is_empty() {
                break Some(Err("no access_token in response".into()));
            }
            break Some(finish_yandex_login(&app, token).await);
        }
        match v["error"].as_str() {
            // Normal while the user hasn't confirmed yet.
            Some("authorization_pending") => {}
            Some("slow_down") => interval += 5,
            Some(other) => break Some(Err(other.to_string())),
            None => break Some(Err(format!("token status {status}"))),
        }
    };

    let (ok, error) = match done {
        Some(Ok(())) => (true, None),
        Some(Err(e)) => (false, Some(e)),
        None => (false, None),
    };
    let _ = app.emit(
        "yandex-auth",
        json!({ "ok": ok, "error": error }),
    );
}

/// Validates the token, wires the client into state, persists it.
async fn finish_yandex_login(app: &AppHandle, token: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let ya = Yandex::new(yandex_client(&state), token.clone());
    ya.account().await.map_err(|_| "invalid_token".to_string())?;
    *state.ya.lock().unwrap() = Some(ya);
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.yandex_token = Some(token);
        config::save(&app, &cfg)?;
    }
    Ok(())
}

// ── Discord Rich Presence ────────────────────────────────────────────

#[tauri::command]
pub fn rpc_update(window: tauri::WebviewWindow, state: State<'_, AppState>, rpc_state: Option<RpcState>) {
    if window.label() != "main" { return; }
    let rpc_guard = state.rpc.lock().unwrap();
    let Some(handle) = rpc_guard.as_ref() else { return; };
    let Some(mut s) = rpc_state else {
        handle.clear();
        return;
    };

    let local_covers_enabled = state.config.lock().unwrap().discord_rpc_local_covers;

    if let Some(ref mut track) = s.track {
        let is_external = track.cover.as_ref().is_some_and(|c| {
            (c.starts_with("https://") || c.starts_with("http://")) && c.len() <= 256
        });

        if !is_external {
            if local_covers_enabled {
                let img_info = track.cover.as_deref().and_then(crate::rpc_covers::extract_image_bytes);
                let cache_key = if let Some((ref bytes, _)) = img_info {
                    crate::rpc_covers::image_cache_key(bytes)
                } else {
                    crate::rpc_covers::meta_cache_key(&track.artist, &track.title)
                };

                if let Some(cached_url) = state.cover_cache.get(&cache_key) {
                    track.cover = Some(cached_url);
                    handle.update(s);
                    return;
                }

                let artist = track.artist.clone();
                let title = track.title.clone();
                let raw_cover = track.cover.take();
                handle.update(s);

                if state.cover_cache.try_start_resolving(&cache_key) {
                    let http = state.http.clone();
                    let cache = state.cover_cache.clone();
                    let rpc_handle = handle.clone();
                    let key = cache_key.clone();

                    tauri::async_runtime::spawn(async move {
                        let url_opt = crate::rpc_covers::resolve_local_cover(
                            &http,
                            &cache,
                            raw_cover.as_deref(),
                            &artist,
                            &title,
                        )
                        .await;
                        cache.finish_resolving(&key);

                        if let Some(url) = url_opt {
                            rpc_handle.update_cover_if_matching(&artist, &title, &url);
                        }
                    });
                }
                return;
            } else {
                track.cover = None;
            }
        }
    }

    handle.update(s);
}

#[tauri::command]
pub fn api_sync_playback(state: crate::api_server::PlaybackSyncPayload) {
    crate::api_server::update_playback_state(state);
}

#[tauri::command]
pub fn rpc_set_enabled(
    state: State<'_, AppState>,
    app: AppHandle,
    enabled: bool,
) -> Result<(), String> {
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.discord_rpc_enabled = enabled;
        config::save(&app, &cfg)?;
    }
    restart_rpc(&state);
    Ok(())
}

// ── Local albums ─────────────────────────────────────────────────────

fn new_album_id() -> String {
    format!(
        "al{:x}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    )
}

#[tauri::command]
pub fn albums_list(state: State<'_, AppState>) -> Vec<Album> { state.albums.lock().unwrap().clone() }

#[tauri::command]
pub fn album_create(app: AppHandle, state: State<'_, AppState>, name: String, cover: Option<String>) -> Result<Album, String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.chars().count() > 200 || cover.as_ref().is_some_and(|c| c.len() > 700000) { return Err("invalid_album".into()); }
    let album = Album { id: new_album_id(), name, cover, tracks: Vec::new(), local_version: 0, publication: None, subscription: None };
    let mut current = state.albums.lock().unwrap(); let mut next = current.clone(); next.insert(0, album.clone());
    crate::community_albums::commit(&app, &mut current, next)?; Ok(album)
}

#[tauri::command]
pub async fn album_delete(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> { crate::community_albums::delete_album(&app, &state, &id).await }

#[tauri::command]
pub fn album_add_track(app: AppHandle, state: State<'_, AppState>, id: String, track: Track) -> Result<Album, String> {
    crate::community_albums::edit(&app, &state, &id, |a| {
        if !a.tracks.iter().any(|t| t.provider == track.provider && t.id == track.id) {
            if a.cover.is_none() { a.cover = track.cover.clone(); }
            a.tracks.push(track);
        }
        Ok(())
    })
}

#[tauri::command]
pub fn album_remove_track(app: AppHandle, state: State<'_, AppState>, id: String, provider: String, track_id: String) -> Result<Album, String> {
    crate::community_albums::edit(&app, &state, &id, |a| { a.tracks.retain(|t| !(t.provider == provider && t.id == track_id)); Ok(()) })
}

// ── Pinned tracks ────────────────────────────────────────────────────

#[tauri::command]
pub async fn pinned_list(app: AppHandle, state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    let mut list: Vec<Track> = config::load_json(&app, "pinned.json").unwrap_or_default();
    let yandex_missing_ids: Vec<String> = list
        .iter()
        .filter(|t| t.provider == "yandex" && (t.artist_id.is_none() || t.artists.is_empty()))
        .map(|t| t.id.clone())
        .collect();
    if !yandex_missing_ids.is_empty() {
        let ya = state.ya.lock().unwrap().clone();
        if let Some(ya) = ya {
            if let Ok(fetched) = ya.tracks_by_ids(&yandex_missing_ids).await {
                let map: std::collections::HashMap<String, Track> =
                    fetched.into_iter().map(|t| (t.id.clone(), t)).collect();
                let mut changed = false;
                for t in list.iter_mut() {
                    if t.provider == "yandex" && (t.artist_id.is_none() || t.artists.is_empty()) {
                        if let Some(full) = map.get(&t.id) {
                            t.artist_id = full.artist_id.clone();
                            t.artists = full.artists.clone();
                            if t.release_date.is_none() {
                                t.release_date = full.release_date.clone();
                            }
                            changed = true;
                        }
                    }
                }
                if changed {
                    let _ = config::save_json(&app, "pinned.json", &list);
                }
            }
        }
    }
    Ok(list)
}

/// Reorders the pinned tracks list and saves to disk.
#[tauri::command]
pub fn pinned_reorder(app: AppHandle, tracks: Vec<Track>) -> Result<Vec<Track>, String> {
    config::save_json(&app, "pinned.json", &tracks)?;
    Ok(tracks)
}

/// Toggles the pin and returns the new pinned list.
#[tauri::command]
pub fn pinned_toggle(app: AppHandle, track: Track) -> Result<Vec<Track>, String> {
    let mut list: Vec<Track> = config::load_json(&app, "pinned.json").unwrap_or_default();
    let was = list.iter().any(|t| t.provider == track.provider && t.id == track.id);
    if was {
        list.retain(|t| !(t.provider == track.provider && t.id == track.id));
    } else {
        list.insert(0, track);
    }
    config::save_json(&app, "pinned.json", &list)?;
    Ok(list)
}

// ── Pinned playlists ──────────────────────────────────────────────────

#[tauri::command]
pub fn pinned_playlists_list(app: AppHandle) -> Vec<PlaylistMeta> {
    config::load_json(&app, "pinned_playlists.json").unwrap_or_default()
}

#[tauri::command]
pub fn pinned_playlists_toggle(
    app: AppHandle,
    playlist: PlaylistMeta,
) -> Result<Vec<PlaylistMeta>, String> {
    let mut list: Vec<PlaylistMeta> =
        config::load_json(&app, "pinned_playlists.json").unwrap_or_default();
    let was = list
        .iter()
        .any(|p| p.provider == playlist.provider && p.id == playlist.id);
    if was {
        list.retain(|p| !(p.provider == playlist.provider && p.id == playlist.id));
    } else {
        list.insert(0, playlist);
    }
    config::save_json(&app, "pinned_playlists.json", &list)?;
    Ok(list)
}

#[tauri::command]
pub fn pinned_playlists_reorder(
    app: AppHandle,
    playlists: Vec<PlaylistMeta>,
) -> Result<Vec<PlaylistMeta>, String> {
    config::save_json(&app, "pinned_playlists.json", &playlists)?;
    Ok(playlists)
}

// ── Save track to disk ───────────────────────────────────────────────

pub fn default_save_dir() -> Result<std::path::PathBuf, String> {
    #[cfg(target_os = "android")]
    {
        let p1 = std::path::Path::new("/storage/emulated/0/Download");
        if p1.exists() {
            Ok(p1.join("Yoxium"))
        } else {
            Ok(std::path::PathBuf::from("/sdcard/Download/Yoxium"))
        }
    }
    #[cfg(target_os = "windows")]
    {
        let home = std::env::var("USERPROFILE").map_err(|_| "no USERPROFILE".to_string())?;
        Ok(std::path::PathBuf::from(home).join("Documents").join("Yoxium"))
    }
    #[cfg(not(any(target_os = "windows", target_os = "android")))]
    {
        let home = std::env::var("HOME").map_err(|_| "no HOME".to_string())?;
        let home_path = std::path::PathBuf::from(home);
        let dot_yoxium = home_path.join(".yoxium").join("tracks");
        if dot_yoxium.exists() {
            Ok(dot_yoxium)
        } else if home_path.join("Music").exists() {
            Ok(home_path.join("Music").join("Yoxium"))
        } else {
            Ok(dot_yoxium)
        }
    }
}

pub fn resolve_save_dir(config: &Config) -> Result<std::path::PathBuf, String> {
    if let Some(ref custom) = config.download_dir {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            if let Some(stripped) = trimmed.strip_prefix("~/") {
                if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
                    return Ok(std::path::PathBuf::from(home).join(stripped));
                }
            }
            return Ok(std::path::PathBuf::from(trimmed));
        }
    }
    default_save_dir()
}

fn save_dir(state: &AppState) -> Result<std::path::PathBuf, String> {
    let cfg = state.config.lock().unwrap();
    resolve_save_dir(&cfg)
}

#[tauri::command]
pub fn get_default_download_dir() -> Result<String, String> {
    default_save_dir().map(|p| p.display().to_string())
}

#[tauri::command]
pub async fn choose_download_dir(current_dir: Option<String>) -> Result<Option<String>, String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let mut builder = rfd::AsyncFileDialog::new().set_title("Select Download Folder");
        if let Some(ref dir) = current_dir {
            let path = std::path::Path::new(dir);
            if path.exists() {
                builder = builder.set_directory(path);
            }
        }
        let folder = builder.pick_folder().await;
        Ok(folder.map(|h| h.path().display().to_string()))
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = current_dir;
        #[cfg(target_os = "android")]
        {
            crate::android_bridge::start_download_folder_picker()?;
            for _ in 0..600 {
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
                let result = crate::android_bridge::poll_download_folder_picker()?;
                if result == "__CANCELLED__" { return Ok(None); }
                if result != "__PENDING__" { return Ok(Some(result)); }
            }
            Err("Folder selection timed out".into())
        }
        #[cfg(target_os = "ios")]
        { Err("Folder picker is not supported on iOS".into()) }
    }
}

#[tauri::command]
pub async fn open_download_dir(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let dir = save_dir(&state)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    #[cfg(desktop)]
    {
        use tauri_plugin_opener::OpenerExt;
        app.opener()
            .open_path(dir.display().to_string(), None::<&str>)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn sanitize_filename(name: &str) -> String { crate::download::safe_name(name) }

async fn download_cover(state: &AppState, track: &Track) -> Option<id3::frame::Picture> {
    let url = track.cover.as_ref()?;
    if !(url.starts_with("https://") || url.starts_with("http://")) { return None; }
    let response = state.download_http.get(url).timeout(std::time::Duration::from_secs(10)).send().await.ok()?;
    if !response.status().is_success() || response.content_length().unwrap_or(0) > 5 * 1024 * 1024 { return None; }
    let bytes = response.bytes().await.ok()?;
    if bytes.len() > 5 * 1024 * 1024 { return None; }
    crate::download::cover_picture(bytes.to_vec())
}

#[tauri::command]
pub async fn save_track(app: AppHandle, state: State<'_, AppState>, track: Track) -> Result<String, String> {
    let direct = resolve_direct(&state, &track).await?;
    let is_local = std::path::Path::new(&direct).is_absolute() || direct.starts_with("file://");
    let bytes = if is_local {
        let p = direct.strip_prefix("file://").unwrap_or(&direct);
        std::fs::read(p).map_err(|e| e.to_string())?
    } else {
        let resp = state
            .download_http
            .get(&direct)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("download status {}", resp.status()));
        }
        resp.bytes().await.map_err(|e| e.to_string())?.to_vec()
    };
    let cover = download_cover(&state, &track).await;
    let bytes = crate::download::tagged_audio(bytes, &track, cover)?;
    let filename = crate::download::track_filename(&track);
    #[cfg(target_os = "android")]
    {
        let folder_uri = state.config.lock().unwrap().download_dir.clone();
        return crate::android_bridge::save_download(&bytes, &filename, "audio/mpeg", folder_uri.as_deref());
    }
    #[cfg(not(target_os = "android"))]
    let _ = app;
    let dir = save_dir(&state)?.join(crate::download::provider_folder(&track.provider));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = crate::download::unique_path(&dir, &filename);
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

#[tauri::command]
pub async fn download_playlist_zip(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    tracks: Vec<Track>,
) -> Result<String, String> {
    if tracks.is_empty() {
        return Err("playlist has no tracks".into());
    }

    let zip_filename = format!("{}.zip", sanitize_filename(&title));
    #[cfg(not(target_os = "android"))]
    let dir = save_dir(&state)?;
    #[cfg(not(target_os = "android"))]
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "android"))]
    let zip_path = crate::download::unique_path(&dir, &zip_filename);
    #[cfg(target_os = "android")]
    let zip_path = std::path::PathBuf::new();

    let mut zip_writer = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o644);

    let mut added_count = 0;
    for (i, track) in tracks.iter().enumerate() {
        // Resolve stream URL
        let direct = match resolve_direct(&state, track).await {
            Ok(url) => url,
            Err(_) => continue,
        };

        // Download audio bytes
        let is_local = std::path::Path::new(&direct).is_absolute() || direct.starts_with("file://");
        let bytes = if is_local {
            let p = direct.strip_prefix("file://").unwrap_or(&direct);
            match std::fs::read(p) {
                Ok(b) => b,
                Err(_) => continue,
            }
        } else {
            let resp = match state.download_http.get(&direct).send().await {
                Ok(r) if r.status().is_success() => r,
                _ => continue,
            };

            match resp.bytes().await {
                Ok(b) => b.to_vec(),
                Err(_) => continue,
            }
        };

        let cover = download_cover(&state, track).await;
        let bytes = crate::download::tagged_audio(bytes, track, cover)?;
        let entry_name = format!("{}/{:02}. {}", crate::download::provider_folder(&track.provider), i + 1, crate::download::track_filename(track));
        zip_writer.start_file(entry_name, options).map_err(|e| e.to_string())?;
        use std::io::Write;
        zip_writer.write_all(&bytes).map_err(|e| e.to_string())?;
        added_count += 1;
    }

    let archive = zip_writer.finish().map_err(|e| e.to_string())?.into_inner();

    if added_count == 0 {
        return Err("failed to download any tracks from the playlist".into());
    }

    #[cfg(target_os = "android")]
    {
        let _ = app;
        let folder_uri = state.config.lock().unwrap().download_dir.clone();
        return crate::android_bridge::save_download(&archive, &zip_filename, "application/zip", folder_uri.as_deref());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        std::fs::write(&zip_path, archive).map_err(|e| e.to_string())?;
    }
    Ok(zip_path.display().to_string())
}

pub fn restart_rpc(state: &AppState) {
    let cfg = state.config.lock().unwrap().clone();
    let mut guard = state.rpc.lock().unwrap();
    if let Some(handle) = guard.as_ref() {
        handle.set_enabled(cfg.discord_rpc_enabled);
    } else {
        *guard = Some(RpcHandle::spawn(cfg.discord_rpc_enabled));
    }
}

// ── Likes ────────────────────────────────────────────────────────────
// Yandex likes go to Yandex; SoundCloud likes stay local. Both surface in
// the Liked tab.

#[tauri::command]
pub async fn yandex_set_like(
    state: State<'_, AppState>,
    track_id: String,
    like: bool,
) -> Result<(), String> {
    let ya = connected_yandex(&state)?;
    let status = ya.account().await?;
    ya.set_like(status.uid, &track_id, like).await
}

#[tauri::command]
pub async fn yandex_liked_ids(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let ya = connected_yandex(&state)?;
    let status = ya.account().await?;
    ya.liked_track_ids(status.uid).await
}

#[tauri::command]
pub fn local_liked_list(app: AppHandle) -> Vec<Track> {
    config::load_local_liked(&app)
}

#[tauri::command]
pub fn local_liked_add(app: AppHandle, track: Track) -> Result<Vec<Track>, String> {
    let mut list = config::load_local_liked(&app);
    if !list.iter().any(|t| t.provider == track.provider && t.id == track.id) {
        list.insert(0, track);
        config::save_local_liked(&app, &list)?;
    }
    Ok(list)
}

#[tauri::command]
pub fn local_liked_remove(
    app: AppHandle,
    provider: String,
    id: String,
) -> Result<Vec<Track>, String> {
    let mut list = config::load_local_liked(&app);
    list.retain(|t| !(t.provider == provider && t.id == id));
    config::save_local_liked(&app, &list)?;
    Ok(list)
}

// ── Rotor ("Моя волна") ──────────────────────────────────────────────

#[tauri::command]
pub async fn rotor_start(
    state: State<'_, AppState>,
    seeds: Option<Vec<String>>,
) -> Result<RotorBatch, String> {
    let ya = connected_yandex(&state)?;
    let default_seeds = vec!["user:onyourwave".to_string()];
    let seeds = seeds.unwrap_or(default_seeds);
    ya.rotor_session_new(&seeds).await
}

#[tauri::command]
pub async fn rotor_next_tracks(
    state: State<'_, AppState>,
    session_id: String,
    queue: Vec<String>,
) -> Result<RotorBatch, String> {
    let ya = connected_yandex(&state)?;
    ya.rotor_session_tracks(&session_id, &queue).await
}

#[tauri::command]
pub async fn rotor_send_feedback(
    state: State<'_, AppState>,
    session_id: String,
    batch_id: String,
    event: serde_json::Value,
) -> Result<(), String> {
    let ya = connected_yandex(&state)?;
    ya.rotor_feedback(&session_id, &batch_id, event).await
}

#[tauri::command]
pub async fn rotor_dislike_track(
    state: State<'_, AppState>,
    session_id: String,
    batch_id: String,
    track_id: String,
) -> Result<(), String> {
    let ya = connected_yandex(&state)?;
    let event = json!({
        "type": "trackDislike",
        "trackId": track_id,
        "timestamp": std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
            .to_string(),
    });
    ya.rotor_feedback(&session_id, &batch_id, event).await
}

#[tauri::command]
pub async fn rotor_dislike_artist(
    state: State<'_, AppState>,
    session_id: String,
    batch_id: String,
    artist_id: String,
) -> Result<(), String> {
    let ya = connected_yandex(&state)?;
    let event = json!({
        "type": "artistDislike",
        "artistId": artist_id,
        "timestamp": std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
            .to_string(),
    });
    ya.rotor_feedback(&session_id, &batch_id, event).await
}

#[tauri::command]
pub async fn yandex_set_dislike(
    state: State<'_, AppState>,
    track_id: String,
) -> Result<(), String> {
    let ya = connected_yandex(&state)?;
    let status = ya.account().await?;
    ya.set_dislike(status.uid, &track_id).await
}

// ── SoundCloud User & Playlists ───────────────────────────────────────

#[tauri::command]
pub async fn soundcloud_status(state: State<'_, AppState>) -> Result<Option<SoundCloudUser>, String> {
    let cfg = state.config.lock().unwrap().clone();
    // OAuth token first: full access (private playlists + likes).
    if let Some(token) = &cfg.soundcloud_token {
        let clean = crate::providers::soundcloud::clean_sc_token(token);
        match state.sc.me(&clean).await {
            Ok(me) => {
                let id = me["id"].as_u64().map(|n| n.to_string()).unwrap_or_default();
                let username = me["username"].as_str().unwrap_or("user").to_string();
                let avatar_url = me["avatar_url"].as_str().map(crate::providers::soundcloud::format_sc_image);
                let permalink_url = me["permalink_url"].as_str().map(String::from);
                return Ok(Some(SoundCloudUser {
                    id,
                    username,
                    avatar_url,
                    permalink_url,
                    authed: true,
                }));
            }
            Err(e) => {
                eprintln!("[soundcloud_status] me() check failed: {e}");
                if !e.contains("401") && !e.contains("Unauthorized") {
                    return Ok(Some(SoundCloudUser {
                        id: String::new(),
                        username: "SoundCloud".into(),
                        avatar_url: None,
                        permalink_url: None,
                        authed: true,
                    }));
                }
            }
        }
    }
    if let Some(user_input) = &cfg.soundcloud_user {
        if let Ok(user) = state.sc.resolve_url(user_input).await {
            let id = user["id"].as_u64().map(|n| n.to_string()).unwrap_or_default();
            let username = user["username"].as_str().unwrap_or("user").to_string();
            let avatar_url = user["avatar_url"].as_str().map(crate::providers::soundcloud::format_sc_image);
            let permalink_url = user["permalink_url"].as_str().map(String::from);
            return Ok(Some(SoundCloudUser {
                id,
                username,
                avatar_url,
                permalink_url,
                authed: false,
            }));
        }
    }
    Ok(None)
}

#[tauri::command]
pub async fn soundcloud_connect_token(
    app: AppHandle,
    state: State<'_, AppState>,
    token: String,
) -> Result<SoundCloudUser, String> {
    let clean = crate::providers::soundcloud::clean_sc_token(&token);
    if clean.is_empty() {
        return Err("empty input".into());
    }
    let me = state.sc.me(&clean).await.map_err(|_| "invalid_token".to_string())?;
    let id = me["id"].as_u64().ok_or("not a soundcloud user profile")?.to_string();
    let username = me["username"].as_str().unwrap_or("user").to_string();
    let avatar_url = me["avatar_url"].as_str().map(crate::providers::soundcloud::format_sc_image);
    let permalink_url = me["permalink_url"].as_str().map(String::from);

    {
        let mut cfg = state.config.lock().unwrap();
        cfg.soundcloud_token = Some(clean);
        config::save(&app, &cfg)?;
    }

    Ok(SoundCloudUser {
        id,
        username,
        avatar_url,
        permalink_url,
        authed: true,
    })
}

#[tauri::command]
pub async fn soundcloud_liked_ids(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let token = {
        let cfg = state.config.lock().unwrap().clone();
        cfg.soundcloud_token
    };
    let Some(token) = token else {
        return Err("soundcloud_not_connected".into());
    };
    let tracks = state.sc.me_likes(&token).await?;
    Ok(tracks.into_iter().map(|t| t.id).collect())
}

#[tauri::command]
pub async fn yandex_stations(state: State<'_, AppState>, language: Option<String>) -> Result<Vec<crate::models::WaveStation>, String> {
    connected_yandex(&state)?.stations(language.as_deref().unwrap_or("ru")).await
}

#[tauri::command]
pub async fn soundcloud_chart_genre(
    state: State<'_, AppState>,
    genre: Option<String>,
    limit: Option<u32>,
) -> Result<Vec<Track>, String> {
    let genre = genre.unwrap_or_else(|| "all".into());
    let limit = limit.unwrap_or(20);
    state.sc.chart_by_genre(&genre, limit).await
}

#[tauri::command]
pub async fn soundcloud_mixed_selections(
    state: State<'_, AppState>,
) -> Result<Vec<crate::models::StationGroup>, String> {
    let token = {
        let cfg = state.config.lock().unwrap().clone();
        cfg.soundcloud_token
    };
    state.sc.mixed_selections(token.as_deref()).await
}

#[tauri::command]
pub async fn soundcloud_liked_tracks(state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    let token = {
        let cfg = state.config.lock().unwrap().clone();
        cfg.soundcloud_token
    };
    let Some(token) = token else {
        return Err("soundcloud_not_connected".into());
    };
    state.sc.me_likes(&token).await
}

#[tauri::command]
pub async fn soundcloud_set_like(
    state: State<'_, AppState>,
    track_id: String,
    like: bool,
) -> Result<(), String> {
    let token = {
        let cfg = state.config.lock().unwrap().clone();
        cfg.soundcloud_token
    };
    let Some(token) = token else {
        return Err("soundcloud_not_connected".into());
    };
    state.sc.set_like(&token, &track_id, like).await
}

#[tauri::command]
pub async fn soundcloud_connect(
    app: AppHandle,
    state: State<'_, AppState>,
    input: String,
) -> Result<SoundCloudUser, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("empty input".into());
    }
    let resolved = state.sc.resolve_url(trimmed).await?;
    let id = resolved["id"].as_u64().ok_or("not a soundcloud user profile")?.to_string();
    let username = resolved["username"].as_str().unwrap_or("user").to_string();
    let avatar_url = resolved["avatar_url"].as_str().map(|u| u.replace("-large.", "-t500x500."));
    let permalink_url = resolved["permalink_url"].as_str().map(String::from);

    {
        let mut cfg = state.config.lock().unwrap();
        cfg.soundcloud_user = Some(trimmed.to_string());
        config::save(&app, &cfg)?;
    }

    Ok(SoundCloudUser {
        id,
        username,
        avatar_url,
        permalink_url,
        authed: false,
    })
}

#[tauri::command]
pub async fn soundcloud_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let mut cfg = state.config.lock().unwrap();
    cfg.soundcloud_user = None;
    cfg.soundcloud_token = None;
    config::save(&app, &cfg)?;
    Ok(())
}

// ── Custom Background Utility ─────────────────────────────────────────

#[tauri::command]
pub fn read_image_as_data_url(path: String) -> Result<String, String> {
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    let ext = std::path::Path::new(&path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mime = match ext.as_str() {
        "gif" => "image/gif",
        "png" => "image/png",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        _ => "image/jpeg",
    };
    use base64::{engine::general_purpose::STANDARD, Engine};
    Ok(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

// ── SoundCloud browser OAuth ──────────────────────────────────────────

/// Opens a small webview on soundcloud.com; an initialization script grabs
/// the OAuth token (from fetch Authorization headers or the oauth_token
/// cookie) and redirects to the local `/sc-auth` capture route.
#[tauri::command]
pub async fn soundcloud_oauth_start(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let port = state.media_port;
    use tauri::webview::WebviewWindowBuilder;
    use tauri::WebviewUrl;
    let script = format!(
        r#"(function(){{
  if (window.__yoxHook) return;
  window.__yoxHook = 1;
  let token = null;
  const of_ = window.fetch;
  window.fetch = function(input, init){{
    try{{
      let h = (init && init.headers) || (input && input.headers);
      let auth = null;
      if (h) {{
        if (typeof h.get === 'function') auth = h.get('Authorization') || h.get('authorization');
        else if (h instanceof Headers) auth = h.get('Authorization');
        else if (typeof h === 'object') auth = h['Authorization'] || h['authorization'];
      }}
      if (auth && String(auth).indexOf('OAuth ') === 0) token = String(auth).slice(6);
    }}catch(e){{}}
    return of_.apply(this, arguments);
  }};
  const xo = XMLHttpRequest.prototype.open;
  const xs = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function(k, v){{
    try{{
      if (String(k).toLowerCase() === 'authorization' && String(v).indexOf('OAuth ') === 0) token = String(v).slice(6);
    }}catch(e){{}}
    return xs.apply(this, arguments);
  }};
  void xo;
  setInterval(function(){{
    if (!token) {{
      const m = document.cookie.match(/(?:^|;\s*)oauth_token=([^;]+)/);
      if (m) token = decodeURIComponent(m[1]);
    }}
    if (token && !window.__yoxSent) {{
      window.__yoxSent = 1;
      try {{ new Image().src = 'http://127.0.0.1:{port}/sc-auth?token=' + encodeURIComponent(token); }} catch(e) {{}}
      setTimeout(function(){{ window.location.href = 'http://127.0.0.1:{port}/sc-auth?token=' + encodeURIComponent(token); }}, 200);
    }}
  }}, 800);
}})();"#,
        port = port
    );
    #[cfg(target_os = "android")]
    crate::android_bridge::open_auth("sc-auth", "https://soundcloud.com/", &script)?;
    #[cfg(not(target_os = "android"))]
    {
    let url = WebviewUrl::External("https://soundcloud.com/".parse().unwrap());
    WebviewWindowBuilder::new(&app, "sc-auth", url)
        .title("Yoxium — SoundCloud Login")
        .inner_size(760.0, 820.0)
        .initialization_script(&script)
        .build()
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Returns the token captured from the auth window (if any), validates it,
/// stores it and closes the window.
#[tauri::command]
pub async fn soundcloud_oauth_poll(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<SoundCloudUser>, String> {
    let Some(token) = crate::media_server::take_sc_oauth_token() else {
        #[cfg(target_os = "android")]
        if !crate::android_bridge::auth_open("sc-auth") { return Err("window_closed".into()); }
        return Ok(None);
    };
    let me = state.sc.me(&token).await.map_err(|e| {
        let _ = app
            .get_webview_window("sc-auth")
            .map(|w| w.close());
        e
    })?;
    let id = me["id"].as_u64().unwrap_or(0).to_string();
    let username = me["username"].as_str().unwrap_or("user").to_string();
    let avatar_url = me["avatar_url"].as_str().map(crate::providers::soundcloud::format_sc_image);
    let permalink_url = me["permalink_url"].as_str().map(String::from);
    let clean = crate::providers::soundcloud::clean_sc_token(&token);
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.soundcloud_token = Some(clean);
        config::save(&app, &cfg)?;
    }
    let _ = app.get_webview_window("sc-auth").map(|w| w.close());
    #[cfg(target_os = "android")]
    crate::android_bridge::close_auth("sc-auth");
    Ok(Some(SoundCloudUser {
        id,
        username,
        avatar_url,
        permalink_url,
        authed: true,
    }))
}

// ── Listening activity stats ──────────────────────────────────────────

/// Days-since-epoch -> "YYYY-MM-DD" in local time.
fn civil_date_today() -> String {
    #[cfg(unix)]
    {
        #[repr(C)]
        struct Tm {
            tm_sec: i32,
            tm_min: i32,
            tm_hour: i32,
            tm_mday: i32,
            tm_mon: i32,
            tm_year: i32,
            tm_wday: i32,
            tm_yday: i32,
            tm_isdst: i32,
            tm_gmtoff: i64,
            tm_zone: *const std::os::raw::c_char,
        }
        extern "C" {
            fn localtime_r(timep: *const i64, result: *mut Tm) -> *mut Tm;
        }
        let t = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        let mut tm: Tm = unsafe { std::mem::zeroed() };
        let res = unsafe { localtime_r(&t, &mut tm) };
        if !res.is_null() {
            return format!("{:04}-{:02}-{:02}", tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday);
        }
    }
    let days = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        / 86_400;
    // Howard Hinnant's civil_from_days algorithm.
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

#[tauri::command]
pub fn stats_record(
    app: AppHandle,
    state: State<'_, AppState>,
    track: Track,
    seconds: f64,
    context: Option<String>,
    date: Option<String>,
) -> Result<(), String> {
    if !(seconds.is_finite()) || seconds <= 0.0 {
        return Ok(());
    }
    let mut s = state.stats.lock().unwrap();
    let date = date
        .filter(|d| d.len() == 10)
        .unwrap_or_else(civil_date_today);
    *s.days.entry(date).or_default() += seconds;

    let key = format!("{}:{}", track.provider, track.id);
    let entry = s.tracks.entry(key).or_insert_with(|| TrackStat {
        title: track.title.clone(),
        artist: track.artist.clone(),
        provider: track.provider.clone(),
        cover: track.cover.clone(),
        seconds: 0.0,
    });
    entry.seconds += seconds;
    if entry.cover.is_none() {
        entry.cover = track.cover.clone();
    }

    if let Some(ctx) = context {
        if !ctx.trim().is_empty() {
            *s.contexts.entry(ctx.trim().to_string()).or_default() += seconds;
        }
    }

    // Throttled disk flush: at most once every 30 seconds.
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    if now.saturating_sub(s.last_flush) > 30 {
        s.last_flush = now;
        let snapshot = s.clone();
        drop(s);
        if let Err(e) = config::save_json(&app, "listen_stats.json", &snapshot) {
            eprintln!("failed to save listen stats: {e}");
        }
    }
    Ok(())
}

#[tauri::command]
pub fn stats_get(state: State<'_, AppState>) -> ListenStats {
    state.stats.lock().unwrap().clone()
}

/// Immediately flushes listen statistics to disk (e.g. before app exit).
#[tauri::command]
pub fn stats_flush(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let mut s = state.stats.lock().unwrap();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    s.last_flush = now;
    let snapshot = s.clone();
    drop(s);
    config::save_json(&app, "listen_stats.json", &snapshot)
}

// ── System capability check ──────────────────────────────────────────

/// On Linux, WebView media playback goes through GStreamer; without the
/// right plugins nothing can play at all (the webview silently stalls).
#[tauri::command]
pub fn system_check() -> SystemCheck {
    #[cfg(target_os = "linux")]
    {
        let required = ["souphttpsrc", "autoaudiosink", "avdec_mp3"];
        let missing: Vec<String> = required
            .iter()
            .filter(|el| !gst_has_element(el))
            .map(|s| s.to_string())
            .collect();
        SystemCheck {
            media_ok: missing.is_empty(),
            missing,
        }
    }
    #[cfg(not(target_os = "linux"))]
    {
        SystemCheck {
            media_ok: true,
            missing: Vec::new(),
        }
    }
}

#[cfg(target_os = "linux")]
fn gst_has_element(name: &str) -> bool {
    std::process::Command::new("gst-inspect-1.0")
        .arg(name)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

// ── Mini Player window ────────────────────────────────────────────────

/// Opens (or focuses) the always-on-top mini player window.
#[cfg(desktop)]
#[tauri::command]
pub async fn open_mini_player(app: AppHandle) -> Result<(), String> {
    use tauri::webview::WebviewWindowBuilder;
    use tauri::WebviewUrl;

    if let Some(win) = app.get_webview_window("mini-player") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.set_always_on_top(true);
        return Ok(());
    }

    let url = WebviewUrl::App("index.html#/mini-player".into());
    let builder = WebviewWindowBuilder::new(&app, "mini-player", url)
        .title("Yoxium Mini Player")
        .inner_size(400.0, 220.0)
        .min_inner_size(340.0, 190.0)
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(false)
        .initialization_script(
            r#"document.addEventListener('DOMContentLoaded', () => {
                document.documentElement.style.background = 'transparent';
                document.body.style.background = 'transparent';
            });"#,
        );

    #[cfg(target_os = "linux")]
    let builder = builder.theme(Some(tauri::Theme::Dark));

    #[cfg(target_os = "windows")]
    let builder = builder.additional_browser_args(crate::WINDOWS_WEBVIEW2_ARGS);

    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
pub async fn open_mini_player(_app: AppHandle) -> Result<(), String> {
    Err("Mini player is only supported on desktop".into())
}

/// Sets always on top state for the mini player window.
#[cfg(desktop)]
#[tauri::command]
pub fn set_mini_player_always_on_top(app: AppHandle, always_on_top: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("mini-player") {
        win.set_always_on_top(always_on_top).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
pub fn set_mini_player_always_on_top(_app: AppHandle, _always_on_top: bool) -> Result<(), String> {
    Ok(())
}

/// Closes the mini player window (invoked from the mini player itself).
#[cfg(desktop)]
#[tauri::command]
pub fn close_mini_player(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("mini-player") {
        let _ = win.hide();
    }
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
pub fn close_mini_player(_app: AppHandle) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub fn android_audio_command(command: String) -> Result<(), String> {
    let _: serde_json::Value = serde_json::from_str(&command).map_err(|_| "invalid_audio_command")?;
    crate::android_bridge::audio_command(&command)
}

// ── Android Media Notification ────────────────────────────────────────

#[tauri::command]
pub fn update_media_notification(
    title: String,
    artist: String,
    cover_url: Option<String>,
    duration_ms: f64,
    position_ms: f64,
    is_playing: bool,
) -> Result<(), String> {
    crate::android_bridge::update_media_notification(
        &title,
        &artist,
        cover_url.as_deref().unwrap_or(""),
        duration_ms as i64,
        position_ms as i64,
        is_playing,
    )
}

#[tauri::command]
pub fn clear_media_notification() -> Result<(), String> {
    crate::android_bridge::clear_media_notification()
}

// ── Auto-updater (download branch) ────────────────────────────────────

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub has_update: bool,
    pub commit_id: String,
    pub commit_message: String,
    pub download_url: String,
    pub filename: String,
    pub date: String,
}

fn parse_semver(s: &str) -> Option<(u64, u64, u64)> {
    let mut digits_start = None;
    let chars: Vec<char> = s.chars().collect();
    for (i, &c) in chars.iter().enumerate() {
        if c.is_ascii_digit() {
            digits_start = Some(i);
            break;
        }
    }
    let start = digits_start?;
    let sub: String = chars[start..].iter().collect();
    let parts: Vec<&str> = sub
        .split(|c: char| !c.is_ascii_digit())
        .filter(|p| !p.is_empty())
        .collect();
    if parts.len() >= 3 {
        let major = parts[0].parse::<u64>().ok()?;
        let minor = parts[1].parse::<u64>().ok()?;
        let patch = parts[2].parse::<u64>().ok()?;
        Some((major, minor, patch))
    } else {
        None
    }
}

#[tauri::command]
pub async fn check_for_updates(state: State<'_, AppState>, force: Option<bool>) -> Result<Option<UpdateInfo>, String> {
    let filename = if cfg!(target_os = "android") { "yoxium.apk" }
        else if cfg!(target_os = "windows") { "yoxium-windows.exe" } else { "yoxium-linux" };
    // A desktop-only release must not advertise an unchanged APK as a newer Android build.
    let url = format!("https://api.github.com/repos/Yomkav2/yoxium/commits?sha=download&path={filename}&per_page=1");
    let resp = state
        .http
        .get(&url)
        .header(reqwest::header::USER_AGENT, "Yoxium")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Ok(None);
    }

    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let last_known = if force.unwrap_or(false) { None } else { state.config.lock().unwrap().last_download_commit.clone() };
    Ok(update_from_history(&json, env!("CARGO_PKG_VERSION"), last_known.as_deref(), filename))
}

fn update_from_history(history: &serde_json::Value, current: &str, dismissed: Option<&str>, filename: &str) -> Option<UpdateInfo> {
    let entry = history.as_array()?.first()?;
    let commit_id = entry["sha"].as_str()?;
    if commit_id.is_empty() || dismissed == Some(commit_id) { return None; }
    let commit_message = entry["commit"]["message"].as_str()?.trim();
    if parse_semver(commit_message)? <= parse_semver(current)? { return None; }
    Some(UpdateInfo {
        has_update: true, commit_id: commit_id.into(), commit_message: commit_message.into(),
        // Pin the download to the same revision that was checked.
        download_url: format!("https://raw.githubusercontent.com/Yomkav2/yoxium/{commit_id}/{filename}"),
        filename: filename.into(), date: entry["commit"]["committer"]["date"].as_str().unwrap_or("").into(),
    })
}

#[tauri::command]
pub async fn apply_update(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    filename: String,
    commit_id: String,
) -> Result<String, String> {
    let expected = if cfg!(target_os = "android") { "yoxium.apk" }
        else if cfg!(target_os = "windows") { "yoxium-windows.exe" } else { "yoxium-linux" };
    if filename != expected { return Err("invalid_update_filename".into()); }
    let resp = state
        .download_http
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Download failed with status: {}", resp.status()));
    }
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;

    // Save safely to the system application folder (avoiding ETXTBSY / file locking on active executables)
    #[cfg(target_os = "android")]
    let final_dest = {
        let cache_dir = app
            .path()
            .app_cache_dir()
            .map_err(|e| format!("Failed to resolve cache dir: {e}"))?;
        std::fs::create_dir_all(&cache_dir).map_err(|e| e.to_string())?;
        let apk_path = cache_dir.join("yoxium_update.apk");
        std::fs::write(&apk_path, &bytes).map_err(|e| e.to_string())?;
        let apk_str = apk_path.to_string_lossy().to_string();
        let launched = crate::android_bridge::install_apk(&apk_str)?;
        if !launched {
            return Err("Failed to launch Android APK package installer".into());
        }
        apk_path
    };

    #[cfg(target_os = "windows")]
    let final_dest = {
        let appdata = std::env::var("APPDATA").unwrap_or_else(|_| "C:\\Users\\Default\\AppData\\Roaming".into());
        let bin_dir = std::path::PathBuf::from(appdata).join("Yoxium").join("bin");
        std::fs::create_dir_all(&bin_dir).map_err(|e| e.to_string())?;
        let p = bin_dir.join("yoxium.exe");
        let tmp_dest = bin_dir.join(format!("yoxium_update_{}.tmp", std::process::id()));
        std::fs::write(&tmp_dest, &bytes).map_err(|e| e.to_string())?;

        let old_dest = bin_dir.join("yoxium.old.exe");
        let _ = std::fs::remove_file(&old_dest);
        if p.exists() {
            let _ = std::fs::rename(&p, &old_dest);
        }
        std::fs::rename(&tmp_dest, &p).map_err(|e| e.to_string())?;
        p
    };

    #[cfg(all(not(target_os = "windows"), not(target_os = "android")))]
    let final_dest = {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
        let bin_dir = std::path::PathBuf::from(home).join(".local").join("bin");
        std::fs::create_dir_all(&bin_dir).map_err(|e| e.to_string())?;
        let p = bin_dir.join("yoxium");
        let tmp_dest = bin_dir.join(format!(".yoxium_update_{}.tmp", std::process::id()));
        std::fs::write(&tmp_dest, &bytes).map_err(|e| e.to_string())?;

        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp_dest, std::fs::Permissions::from_mode(0o755));
        // Unlinking or renaming over a running executable on POSIX removes the directory entry without ETXTBSY
        let _ = std::fs::remove_file(&p);
        std::fs::rename(&tmp_dest, &p).map_err(|e| e.to_string())?;
        let _ = std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755));
        p
    };

    #[cfg(all(unix, not(target_os = "android")))]
    {
        let _ = install_linux_desktop_file(&final_dest);
    }

    #[cfg(target_os = "windows")]
    {
        let _ = install_windows_shortcut(&final_dest);
    }

    #[cfg(not(target_os = "android"))]
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.last_download_commit = Some(commit_id);
        let _ = config::save(&app, &cfg);
    }

    #[cfg(not(target_os = "android"))]
    {
        // Automatically relaunch application with the updated binary!
        let dest_clone = final_dest.clone();
        let app_handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(500));
            let mut command = std::process::Command::new(&dest_clone);
            #[cfg(target_os = "linux")]
            command
                .env_remove("WEBKIT_GST_ENABLE_AUDIO_MIXER")
                .env("PULSE_PROP_state.restore-props", "false")
                .env("__NV_DISABLE_EXPLICIT_SYNC", "1");
            let _ = command.spawn();
            app_handle.exit(0);
        });
    }

    Ok(final_dest.display().to_string())
}

#[cfg(all(unix, not(target_os = "android")))]
fn install_linux_desktop_file(exec_path: &std::path::Path) -> Result<(), String> {
    let home = std::env::var("HOME").map_err(|e| e.to_string())?;
    let apps_dir = std::path::PathBuf::from(home).join(".local").join("share").join("applications");
    std::fs::create_dir_all(&apps_dir).map_err(|e| e.to_string())?;
    let desktop_file = apps_dir.join("yoxium.desktop");
    let content = format!(
        "[Desktop Entry]\nName=Yoxium\nGenericName=Music Player\nComment=Music player for SoundCloud and Yandex Music\nExec=\"{}\"\nIcon=yoxium\nTerminal=false\nType=Application\nCategories=AudioVideo;Audio;Player;\nStartupWMClass=yoxium\n",
        exec_path.display()
    );
    std::fs::write(desktop_file, content).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn install_windows_shortcut(exec_path: &std::path::Path) -> Result<(), String> {
    let appdata = std::env::var("APPDATA").map_err(|e| e.to_string())?;
    let start_menu = std::path::PathBuf::from(appdata)
        .join("Microsoft")
        .join("Windows")
        .join("Start Menu")
        .join("Programs");
    std::fs::create_dir_all(&start_menu).map_err(|e| e.to_string())?;
    let lnk = start_menu.join("Yoxium.lnk");
    let script = format!(
        "$WshShell = New-Object -comObject WScript.Shell; $Shortcut = $WshShell.CreateShortcut('{}'); $Shortcut.TargetPath = '{}'; $Shortcut.Save()",
        lnk.display(),
        exec_path.display()
    );
    let _ = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output();
    Ok(())
}

/// Automatically checks on startup if Yoxium is installed in the system application menu
/// (KDE/GNOME/Rofi on Linux via .desktop, Start Menu on Windows via shortcut)
#[tauri::command]
pub fn check_or_install_system(_app: AppHandle) -> Result<(), String> {
#[allow(unused_variables)]
    if let Ok(current_exe) = std::env::current_exe() {
        #[cfg(all(unix, not(target_os = "android")))]
        {
            let home = std::env::var("HOME").unwrap_or_default();
            if !home.is_empty() {
                let target = std::path::PathBuf::from(&home).join(".local").join("bin").join("yoxium");
                let apps_dir = std::path::PathBuf::from(&home).join(".local").join("share").join("applications");
                let desktop = apps_dir.join("yoxium.desktop");

                // If not in .local/bin or desktop file missing, install!
                if !desktop.exists() || current_exe != target {
                    if let Some(parent) = target.parent() {
                        let _ = std::fs::create_dir_all(parent);
                    }
                    if current_exe != target {
                        if let Ok(bytes) = std::fs::read(&current_exe) {
                            if let Some(parent) = target.parent() {
                                let tmp_dest = parent.join(format!(".yoxium_install_{}.tmp", std::process::id()));
                                if std::fs::write(&tmp_dest, bytes).is_ok() {
                                    use std::os::unix::fs::PermissionsExt;
                                    let _ = std::fs::set_permissions(&tmp_dest, std::fs::Permissions::from_mode(0o755));
                                    let _ = std::fs::remove_file(&target);
                                    let _ = std::fs::rename(&tmp_dest, &target);
                                    let _ = std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755));
                                }
                            }
                        }
                    }
                    let _ = install_linux_desktop_file(&target);
                }
            }
        }

        #[cfg(target_os = "windows")]
        {
            if let Ok(appdata) = std::env::var("APPDATA") {
                let bin_dir = std::path::PathBuf::from(&appdata).join("Yoxium").join("bin");
                let target = bin_dir.join("yoxium.exe");
                let start_menu_lnk = std::path::PathBuf::from(&appdata)
                    .join("Microsoft")
                    .join("Windows")
                    .join("Start Menu")
                    .join("Programs")
                    .join("Yoxium.lnk");

                if !start_menu_lnk.exists() || current_exe != target {
                    let _ = std::fs::create_dir_all(&bin_dir);
                    let _ = std::fs::copy(&current_exe, &target);
                    let _ = install_windows_shortcut(&target);
                }
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub fn dismiss_update(
    app: AppHandle,
    state: State<'_, AppState>,
    commit_id: String,
) -> Result<(), String> {
    let mut cfg = state.config.lock().unwrap();
    cfg.last_download_commit = Some(commit_id);
    config::save(&app, &cfg)
}

#[tauri::command]
pub async fn spotify_test_status(state: State<'_, AppState>) -> Result<bool, String> {
    let has_token = state.spotify.test_connection().await;
    Ok(has_token)
}

#[tauri::command]
pub async fn spotify_status(state: State<'_, AppState>) -> Result<Option<SpotifyUser>, String> {
    let cfg = state.config.lock().unwrap().clone();
    if let Some(token) = cfg.spotify_token {
        if state.spotify.get_user_token().await.is_none() {
            state.spotify.set_user_token(Some(token.clone())).await;
        }
        match state.spotify.me().await {
            Ok(u) => Ok(Some(u)),
            Err(e) => {
                eprintln!("[spotify_status] me() check: {e}");
                if let Some(saved) = cfg.spotify_user {
                    Ok(Some(saved))
                } else {
                    Ok(Some(SpotifyUser {
                        id: "spotify_user".into(),
                        display_name: "Spotify Account".into(),
                        avatar_url: None,
                        product: Some("connected".into()),
                    }))
                }
            }
        }
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub async fn spotify_login(
    app: AppHandle,
    state: State<'_, AppState>,
    token: String,
) -> Result<SpotifyUser, String> {
    let clean = token.trim();
    if clean.is_empty() {
        return Err("Token cannot be empty".into());
    }
    let actual_token = if clean.contains("sp_dc=") || (clean.starts_with("AQ") && !clean.starts_with("BQC")) {
        let cookie_val = clean.strip_prefix("sp_dc=").unwrap_or(clean).trim();
        let client = reqwest::Client::builder()
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")
            .build()
            .map_err(|e| e.to_string())?;
        let res = client
            .get("https://open.spotify.com/get_access_token?reason=transport&productType=web_player")
            .header("Cookie", format!("sp_dc={cookie_val}"))
            .header("Referer", "https://open.spotify.com/")
            .send()
            .await
            .map_err(|e| format!("Failed to exchange sp_dc cookie: {e}"))?;
        if res.status().is_success() {
            let j: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
            j["accessToken"].as_str().map(String::from).ok_or_else(|| "Could not extract accessToken from Spotify".to_string())?
        } else {
            return Err("Invalid or expired sp_dc cookie".into());
        }
    } else {
        clean.strip_prefix("Bearer ").unwrap_or(clean).trim().to_string()
    };

    let user = state.spotify.validate_user_token(&actual_token).await.map_err(|_| "spotify_reconnect_required")?;
    state.spotify.set_user_token(Some(actual_token.clone())).await;
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.spotify_token = Some(actual_token);
        cfg.spotify_user = Some(user.clone());
        let _ = config::save(&app, &cfg);
    }
    Ok(user)
}

pub(crate) fn spotify_auth_script(port: u16, callback: &str) -> String {
    format!(
        r#"(function(){{
  if (window.__yoxSpHook) return;
  window.__yoxSpHook = 1;

  function reportSuccess(tok, name, avatar, client) {{
    if (!tok || window.__yoxSpSent) return;
    window.__yoxSpSent = 1;
    var u = 'http://127.0.0.1:{port}/{callback}?token=' + encodeURIComponent(tok);
    if (name) u += '&name=' + encodeURIComponent(name);
    if (avatar) u += '&avatar=' + encodeURIComponent(avatar);
    if (client) u += '&clientToken=' + encodeURIComponent(client);
    try {{ new Image().src = u; }} catch(e) {{}}
    setTimeout(function(){{ window.location.href = u; }}, 150);
  }}

  function handleAuthHeader(auth, client) {{
    if (!auth || window.__yoxSpSent) return;
    if (location.hostname !== 'open.spotify.com') return;
    var s = String(auth);
    if (s.indexOf('Bearer BQ') === 0 && s.length > 80) {{
      var tok = s.slice(7).trim();
      if (window.__yoxSpChecking) return;
      window.__yoxSpChecking = true;
      var headers = {{ 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json', 'app-platform': 'WebPlayer' }};
      if (client) headers['client-token'] = client;
      of_('https://api-partner.spotify.com/pathfinder/v2/query', {{
        method: 'POST', headers: headers,
        body: JSON.stringify({{operationName:'profileAttributes',variables:{{}},extensions:{{persistedQuery:{{version:1,sha256Hash:'08ffb4730af3746e04a8301396f20875dbbce10c75243803091a9274eacc8ac0'}}}}}})
      }}).then(function(r){{ return r.json(); }}).then(function(body){{
        var profile = body && body.data && body.data.me && body.data.me.profile;
        if (profile && profile.username) reportSuccess(tok, profile.name || profile.username, profile.avatar && profile.avatar.sources && profile.avatar.sources[0] && profile.avatar.sources[0].url, client);
      }}).catch(function(){{}}).finally(function(){{ window.__yoxSpChecking = false; }});
    }}
  }}

  // 1. Hook fetch to intercept Web Player requests on open.spotify.com
  var of_ = window.fetch;
  window.fetch = function(input, init){{
    try {{
      if (location.hostname === 'open.spotify.com') {{
        var h = (init && init.headers) || (input && input.headers);
        var auth = null;
        if (h) {{
          if (typeof h.get === 'function') auth = h.get('Authorization') || h.get('authorization');
          else if (h instanceof Headers) auth = h.get('Authorization');
          else if (typeof h === 'object') auth = h['Authorization'] || h['authorization'];
        }}
        if (auth) handleAuthHeader(auth, new Headers(h).get('client-token'));
      }}
    }} catch(e) {{}}
    return of_.apply(this, arguments);
  }};

  // 2. Hook XMLHttpRequest
  var xs = XMLHttpRequest.prototype.setRequestHeader;
  var xsend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.setRequestHeader = function(k, v){{
    this.__yoxHeaders = this.__yoxHeaders || {{}};
    this.__yoxHeaders[String(k).toLowerCase()] = v;
    return xs.apply(this, arguments);
  }};
  XMLHttpRequest.prototype.send = function(){{
    var h = this.__yoxHeaders || {{}};
    if (location.hostname === 'open.spotify.com') handleAuthHeader(h.authorization, h['client-token']);
    return xsend.apply(this, arguments);
  }};

  // 3. Periodic storage scanner (cookies are not API bearer tokens)
  setInterval(function(){{
    if (window.__yoxSpSent) return;
    if (location.hostname !== 'open.spotify.com') return;

    try {{
      for (var i = 0; i < sessionStorage.length; i++) {{
        var sk = sessionStorage.key(i);
        var sv = sessionStorage.getItem(sk);
        if (sv && typeof sv === 'string') {{
          if (sv.indexOf('BQ') === 0 && sv.length > 80) {{
            handleAuthHeader('Bearer ' + sv);
            return;
          }}
          var m = sv.match(/Bearer\s+(BQ[a-zA-Z0-9_-]{{80,}})/);
          if (m) {{ handleAuthHeader('Bearer ' + m[1]); return; }}
        }}
      }}
    }} catch(e) {{}}

    try {{
      for (var j = 0; j < localStorage.length; j++) {{
        var lk = localStorage.key(j);
        var lv = localStorage.getItem(lk);
        if (lv && typeof lv === 'string') {{
          if (lv.indexOf('BQ') === 0 && lv.length > 80) {{
            handleAuthHeader('Bearer ' + lv);
            return;
          }}
          var lm = lv.match(/Bearer\s+(BQ[a-zA-Z0-9_-]{{80,}})/);
          if (lm) {{ handleAuthHeader('Bearer ' + lm[1]); return; }}
        }}
      }}
    }} catch(e) {{}}

  }}, 500);
}})();"#,
        port = port, callback = callback
    )
}

#[tauri::command]
pub async fn spotify_oauth_start(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let port = state.media_port;
    use tauri::webview::WebviewWindowBuilder;
    use tauri::WebviewUrl;

    let script = spotify_auth_script(port, "sp-auth");
    #[cfg(target_os = "android")]
    crate::android_bridge::open_auth("sp-auth", "https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F", &script)?;
    #[cfg(not(target_os = "android"))]
    {
    let url = WebviewUrl::External("https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F".parse().unwrap());
    WebviewWindowBuilder::new(&app, "sp-auth", url)
        .title("Yoxium — Spotify Login")
        .inner_size(760.0, 820.0)
        .initialization_script(&script)
        .build()
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn spotify_oauth_poll(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<SpotifyUser>, String> {
    if let Some(payload) = crate::media_server::take_spotify_oauth_payload() {
        let token = payload.token;
        let previous_client = state.spotify.web_client_token().await;
        state.spotify.set_web_client_token(payload.client_token.clone()).await;
        let user = match state.spotify.validate_user_token(&token).await {
            Ok(user) => user,
            Err(error) => {
                state.spotify.set_web_client_token(previous_client).await;
                return Err(error);
            }
        };
        state.spotify.set_user_token(Some(token.clone())).await;
        let _ = app.get_webview_window("sp-auth").map(|w| w.close());
        #[cfg(target_os = "android")]
        crate::android_bridge::close_auth("sp-auth");
        {
            let mut cfg = state.config.lock().unwrap();
            cfg.spotify_token = Some(token);
            cfg.spotify_client_token = payload.client_token;
            cfg.spotify_user = Some(user.clone());
            let _ = config::save(&app, &cfg);
        }
        return Ok(Some(user));
    }

    #[cfg(target_os = "android")]
    if !crate::android_bridge::auth_open("sp-auth") { return Err("window_closed".into()); }
    #[cfg(not(target_os = "android"))]
    if app.get_webview_window("sp-auth").is_none() {
        return Err("window_closed".into());
    }

    Ok(None)
}

#[tauri::command]
pub async fn spotify_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.spotify.set_user_token(None).await;
    state.spotify.set_web_client_token(None).await;
    let mut cfg = state.config.lock().unwrap();
    cfg.spotify_token = None;
    cfg.spotify_client_token = None;
    cfg.spotify_user = None;
    config::save(&app, &cfg)
}

#[tauri::command]
pub async fn spotify_liked_tracks(
    app: AppHandle,
    state: State<'_, AppState>,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<Vec<Track>, String> {
    if state.spotify.get_user_token().await.is_none() {
        let tok = state.config.lock().unwrap().spotify_token.clone();
        if let Some(t) = tok {
            state.spotify.set_user_token(Some(t)).await;
        }
    }
    let result = if limit.is_none() && offset.is_none() {
        state.spotify.all_liked_tracks().await
    } else {
        state.spotify.liked_tracks(limit.unwrap_or(50), offset.unwrap_or(0)).await
    };
    let connected = state.config.lock().unwrap().spotify_token.is_some();
    if result.is_err() && connected {
        if crate::spotify_session::refresh(&app, &state).await.is_ok() {
            return if limit.is_none() && offset.is_none() { state.spotify.all_liked_tracks().await }
                else { state.spotify.liked_tracks(limit.unwrap_or(50), offset.unwrap_or(0)).await };
        }
    }
    result
}

#[tauri::command]
pub async fn spotify_liked_ids(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    if state.spotify.get_user_token().await.is_none() {
        let tok = state.config.lock().unwrap().spotify_token.clone();
        if let Some(t) = tok {
            state.spotify.set_user_token(Some(t)).await;
        }
    }
    state.spotify.liked_track_ids().await
}

#[tauri::command]
pub async fn spotify_user_playlists(
    state: State<'_, AppState>,
) -> Result<Vec<PlaylistMeta>, String> {
    if state.spotify.get_user_token().await.is_none() {
        let tok = state.config.lock().unwrap().spotify_token.clone();
        if let Some(t) = tok {
            state.spotify.set_user_token(Some(t)).await;
        }
    }
    state.spotify.user_playlists().await
}

#[tauri::command]
pub async fn spotify_set_like(
    state: State<'_, AppState>,
    track_id: String,
    like: bool,
) -> Result<(), String> {
    state.spotify.set_like(&track_id, like).await
}

// ── Local Audio Files ─────────────────────────────────────────────────

#[tauri::command]
pub async fn import_local_audio(app: AppHandle, name: String, data: String) -> Result<Track, String> {
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    persist_local_audio(&root, name, data)
}

#[tauri::command]
pub async fn local_library_load(app: AppHandle) -> Result<Vec<Track>, String> {
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join("local-audio").join("library.json");
    tauri::async_runtime::spawn_blocking(move || {
        match std::fs::read(&path) {
            Ok(bytes) => serde_json::from_slice::<Vec<Track>>(&bytes).map_err(|e| e.to_string()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
            Err(error) => Err(error.to_string()),
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn local_library_save(app: AppHandle, tracks: Vec<Track>) -> Result<(), String> {
    if tracks.len() > 100_000 || tracks.iter().any(|track| track.provider != "local") {
        return Err("invalid_local_library".into());
    }
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join("local-audio").join("library.json");
    tauri::async_runtime::spawn_blocking(move || {
        let parent = path.parent().ok_or_else(|| "invalid_local_library_path".to_string())?;
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        let bytes = serde_json::to_vec(&tracks).map_err(|e| e.to_string())?;
        let temp = parent.join(format!("library-{}.tmp", std::process::id()));
        std::fs::write(&temp, bytes).map_err(|e| e.to_string())?;
        if path.exists() { std::fs::remove_file(&path).map_err(|e| e.to_string())?; }
        std::fs::rename(temp, path).map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())?
}

fn persist_local_audio(root: &std::path::Path, name: String, data: String) -> Result<Track, String> {
    use base64::Engine;
    use md5::{Digest, Md5};
    let name: String = name.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c }).take(200).collect();
    let ext = std::path::Path::new(&name).extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    if !matches!(ext.as_str(), "mp3" | "flac" | "wav" | "ogg" | "m4a" | "aac" | "mp4") || data.len() > 360_000_000 { return Err("invalid_local_audio".into()); }
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|_| "invalid_local_audio")?;
    if bytes.is_empty() { return Err("invalid_local_audio".into()); }
    let hash = format!("{:x}", Md5::digest(&bytes));
    let dir = root.join("local-audio").join(hash);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(name);
    if !path.exists() { std::fs::write(&path, bytes).map_err(|e| e.to_string())?; }
    track_from_local_file(&path).ok_or_else(|| "invalid_local_audio".into())
}

#[tauri::command]
pub async fn scan_local_audio_files(paths: Vec<String>) -> Result<Vec<Track>, String> {
    tauri::async_runtime::spawn_blocking(move || scan_local_audio_paths(paths)).await.map_err(|e| e.to_string())
}

fn scan_local_audio_paths(paths: Vec<String>) -> Vec<Track> {
    let mut tracks = Vec::new();
    for p in paths {
        let path = std::path::Path::new(&p);
        if path.is_file() {
            if let Some(t) = track_from_local_file(path) {
                tracks.push(t);
            }
        } else if path.is_dir() {
            scan_dir_recursive(path, &mut tracks);
        }
    }
    tracks
}

#[tauri::command]
pub fn get_default_music_dir() -> Result<Option<String>, String> {
    #[cfg(unix)]
    {
        if let Ok(home) = std::env::var("HOME") {
            let music = std::path::PathBuf::from(home).join("Music");
            if music.exists() {
                return Ok(Some(music.display().to_string()));
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(userprofile) = std::env::var("USERPROFILE") {
            let music = std::path::PathBuf::from(userprofile).join("Music");
            if music.exists() {
                return Ok(Some(music.display().to_string()));
            }
        }
    }
    Ok(None)
}

fn scan_dir_recursive(dir: &std::path::Path, out: &mut Vec<Track>) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_file() {
                if let Some(t) = track_from_local_file(&p) {
                    out.push(t);
                    if out.len() >= 5000 {
                        return;
                    }
                }
            } else if p.is_dir() {
                // Ignore hidden folders
                if !entry.file_name().to_string_lossy().starts_with('.') {
                    scan_dir_recursive(&p, out);
                }
            }
        }
    }
}

fn track_from_local_file(path: &std::path::Path) -> Option<Track> {
    let ext = path.extension()?.to_str()?.to_lowercase();
    match ext.as_str() {
        "mp3" | "flac" | "wav" | "ogg" | "m4a" | "aac" | "mp4" => {}
        _ => return None,
    }
    let clean_stem = crate::download::clean_title(path.file_stem()?.to_str()?);
    let file_stem = clean_stem.as_str();
    let path_str = path.to_str()?.to_string();

    let (artist, title) = if let Some((a, t)) = file_stem.split_once(" - ") {
        (a.trim().to_string(), t.trim().to_string())
    } else {
        ("Local Music".to_string(), file_stem.trim().to_string())
    };

    use id3::TagLike;
    use base64::Engine;
    let metadata = id3::Tag::read_from_path(path).ok();
    let title = metadata.as_ref().and_then(|tag| tag.title()).map(crate::download::clean_title).unwrap_or(title);
    let artist = metadata.as_ref().and_then(|tag| tag.artist()).map(str::to_owned).unwrap_or(artist);
    let album = metadata.as_ref().and_then(|tag| tag.album()).map(str::to_owned);
    let cover = metadata.as_ref().and_then(|tag| tag.pictures().find(|pic| pic.data.len() <= 5 * 1024 * 1024 && matches!(pic.mime_type.as_str(), "image/jpeg" | "image/png")))
        .map(|pic| format!("data:{};base64,{}", pic.mime_type, base64::engine::general_purpose::STANDARD.encode(&pic.data)));

    let id = format!("local_{}", md5_hex(&path_str));

    Some(Track {
        id,
        provider: "local".into(),
        title,
        artist,
        album,
        duration_ms: local_audio_duration(path),
        cover,
        stream_ref: serde_json::json!({ "localPath": path_str }),
        liked: false,
        permalink: None,
        artist_id: None,
        artists: Vec::new(),
        release_date: None,
    })
}

fn local_audio_duration(path: &std::path::Path) -> u64 {
    use lofty::file::AudioFile;
    lofty::probe::Probe::open(path)
        .and_then(|probe| probe.options(lofty::config::ParseOptions::new().read_tags(false)).read())
        .map(|file| file.properties().duration().as_millis() as u64)
        .unwrap_or(0)
}

/// Backfill old imports off the UI thread, without rescanning folders or covers.
#[tauri::command]
pub async fn local_audio_durations(paths: Vec<String>) -> Result<std::collections::HashMap<String, u64>, String> {
    if paths.len() > 100 { return Err("too_many_local_files".into()); }
    tauri::async_runtime::spawn_blocking(move || paths.into_iter().filter_map(|path| {
        let duration = local_audio_duration(std::path::Path::new(&path));
        (duration > 0).then_some((path, duration))
    }).collect()).await.map_err(|e| e.to_string())
}

fn md5_hex(s: &str) -> String {
    use md5::{Digest, Md5};
    let mut hasher = Md5::new();
    hasher.update(s.as_bytes());
    format!("{:x}", hasher.finalize())
}

// ── YOXI HUB / Yoxium User & Premium ──────────────────────────────────

#[tauri::command]
pub fn yoxium_android_login(state: State<'_, AppState>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    return crate::android_bridge::open_auth("yoxi-auth", &crate::yoxium_premium::login_url(state.media_port), "");
    #[cfg(not(target_os = "android"))]
    { let _ = state; Err("android_only".into()) }
}

#[tauri::command]
pub fn yoxium_login_url(state: State<'_, AppState>) -> String {
    crate::yoxium_premium::login_url(state.media_port)
}

#[tauri::command]
pub async fn yoxium_login_poll(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<crate::yoxium_premium::YoxiumAccount>, String> {
    let Some(payload) = crate::media_server::take_yoxium_login() else {
        #[cfg(target_os = "android")]
        if !crate::android_bridge::auth_open("yoxi-auth") { return Err("window_closed".into()); }
        return Ok(None);
    };

    if let Some(error) = payload.error {
        return Err(format!("yoxium_{error}"));
    }

    let Some(token) = payload.token else {
        return Ok(None);
    };

    let account = crate::yoxium_premium::fetch_session(&state.http, &token).await?;

    {
        let mut cfg = state.config.lock().unwrap();
        cfg.yoxium_token = Some(token.clone());
        cfg.yoxium_user = Some(account.clone());
        let _ = crate::config::save(&app, &cfg);
        let _ = crate::config::save_json(&app, "yoxium_session.json", &crate::config::YoxiumSession {
            token: token.clone(),
            user: Some(account.clone()),
        });
    }

    Ok(Some(account))
}

#[tauri::command]
pub async fn yoxium_account_status(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<crate::yoxium_premium::YoxiumAccount>, String> {
    let token = state.config.lock().unwrap().yoxium_token.clone();
    let Some(token) = token else {
        return Ok(None);
    };

    match crate::yoxium_premium::fetch_session(&state.http, &token).await {
        Ok(acc) => {
            let mut cfg = state.config.lock().unwrap();
            if cfg.yoxium_token.as_deref() != Some(&token) { return Ok(cfg.yoxium_user.clone()); }
            cfg.yoxium_user = Some(acc.clone());
            let _ = crate::config::save(&app, &cfg);
            let _ = crate::config::save_json(&app, "yoxium_session.json", &crate::config::YoxiumSession {
                token: token.clone(),
                user: Some(acc.clone()),
            });
            Ok(Some(acc))
        }
        Err(e) => {
            if e == "yoxium_session_expired" {
                crate::yoxium_premium::invalidate_session(&app, &state, &token);
                return Ok(state.config.lock().unwrap().yoxium_user.clone());
            }
            eprintln!("[yoxium_account_status] session temporarily unavailable");
            let cached = state.config.lock().unwrap().yoxium_user.clone();
            Ok(cached)
        }
    }
}

#[tauri::command]
pub async fn yoxium_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let token = state.config.lock().unwrap().yoxium_token.clone();

    if let Some(token) = token {
        let client = crate::yoxium_premium::YoxiumAuth::with_base_url(
            crate::yoxium_premium::YOXI_BASE_URL,
            token,
        );
        let _ = client.logout().await;
    }

    let mut cfg = state.config.lock().unwrap();
    cfg.yoxium_token = None;
    cfg.yoxium_user = None;
    crate::config::save(&app, &cfg)?;
    if let Some(path) = app.path().app_data_dir().ok().map(|d| d.join("yoxium_session.json")) {
        let _ = std::fs::remove_file(path);
    }

    Ok(())
}

#[tauri::command]
pub fn show_desktop_notification(
    app: AppHandle,
    title: String,
    body: String,
) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}



#[tauri::command]
pub fn game_sync_status() -> crate::api_server::GameSyncStatus {
    crate::api_server::game_sync_status()
}

#[tauri::command]
pub fn album_reorder_tracks(app: AppHandle, state: State<'_, AppState>, id: String, order: Vec<usize>) -> Result<Album, String> {
    crate::community_albums::edit(&app, &state, &id, |album| {
        let mut sorted = order.clone(); sorted.sort_unstable();
        if sorted != (0..album.tracks.len()).collect::<Vec<_>>() { return Err("invalid_order".into()); }
        album.tracks = order.iter().map(|&i| album.tracks[i].clone()).collect(); Ok(())
    })
}

#[tauri::command]
pub fn recent_list(state: State<'_, AppState>) -> Vec<Track> { state.recent.lock().unwrap().clone() }

#[tauri::command]
pub async fn recent_record(app: AppHandle, state: State<'_, AppState>, track: Track) -> Result<Vec<Track>, String> {
    let snapshot = {
        let mut recent = state.recent.lock().unwrap();
        recent.retain(|previous| previous.provider != track.provider || previous.id != track.id);
        recent.insert(0, track);
        recent.truncate(40);
        recent.clone()
    };
    config::save_json(&app, "recent_tracks.json", &snapshot)?;
    Ok(snapshot)
}

// ── Deezer commands ───────────────────────────────────────────────────

#[tauri::command]
pub async fn deezer_login(
    app: AppHandle,
    state: State<'_, AppState>,
    arl: String,
) -> Result<crate::providers::deezer::DeezerUser, String> {
    let user = state.deezer.validate_arl(&arl).await?;
    let mut cfg = state.config.lock().unwrap();
    cfg.deezer_arl = Some(arl);
    cfg.deezer_user = Some(user.clone());
    config::save(&app, &cfg)?;
    Ok(user)
}

#[tauri::command]
pub async fn deezer_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.deezer.set_arl(None).await;
    let mut cfg = state.config.lock().unwrap();
    cfg.deezer_arl = None;
    cfg.deezer_user = None;
    config::save(&app, &cfg)?;
    Ok(())
}

#[tauri::command]
pub async fn deezer_oauth_start(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let port = state.media_port;
    use tauri::webview::WebviewWindowBuilder;
    use tauri::WebviewUrl;
    let script = format!(
        r#"(function(){{
  if (window.__yoxDeezerHook) return;
  window.__yoxDeezerHook = 1;
  let arl = null;
  function check() {{
    try {{
      const m = document.cookie.match(/(?:^|;\s*)arl=([^;]+)/);
      if (m && m[1]) arl = decodeURIComponent(m[1].trim());
    }} catch(e) {{}}
    if (arl && !window.__yoxSent) {{
      window.__yoxSent = 1;
      const target = 'http://127.0.0.1:{port}/deezer-auth?arl=' + encodeURIComponent(arl);
      try {{ new Image().src = target; }} catch(e) {{}}
      setTimeout(function(){{ window.location.href = target; }}, 200);
    }}
  }}
  setInterval(check, 800);
  check();
}})();"#,
        port = port
    );
    #[cfg(target_os = "android")]
    crate::android_bridge::open_auth("deezer-auth", "https://www.deezer.com/login", &script)?;
    #[cfg(not(target_os = "android"))]
    {
        let url = WebviewUrl::External("https://www.deezer.com/login".parse().unwrap());
        WebviewWindowBuilder::new(&app, "deezer-auth", url)
            .title("Yoxium — Deezer Login")
            .inner_size(760.0, 820.0)
            .initialization_script(&script)
            .build()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn deezer_oauth_poll(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<crate::providers::deezer::DeezerUser>, String> {
    let Some(arl) = crate::media_server::take_deezer_arl() else {
        #[cfg(target_os = "android")]
        if !crate::android_bridge::auth_open("deezer-auth") { return Err("window_closed".into()); }
        #[cfg(not(target_os = "android"))]
        if app.get_webview_window("deezer-auth").is_none() {
            return Err("window_closed".into());
        }
        return Ok(None);
    };

    let user = state.deezer.validate_arl(&arl).await.map_err(|e| {
        let _ = app.get_webview_window("deezer-auth").map(|w| w.close());
        e
    })?;

    {
        let mut cfg = state.config.lock().unwrap();
        cfg.deezer_arl = Some(arl);
        cfg.deezer_user = Some(user.clone());
        config::save(&app, &cfg)?;
    }
    let _ = app.get_webview_window("deezer-auth").map(|w| w.close());
    #[cfg(target_os = "android")]
    crate::android_bridge::close_auth("deezer-auth");
    Ok(Some(user))
}

#[tauri::command]
pub async fn deezer_status(state: State<'_, AppState>) -> Result<Option<crate::providers::deezer::DeezerUser>, String> {
    if let Some(user) = state.deezer.get_user().await {
        return Ok(Some(user));
    }
    let (arl, saved_user) = {
        let cfg = state.config.lock().unwrap();
        (cfg.deezer_arl.clone(), cfg.deezer_user.clone())
    };
    if let Some(arl) = arl {
        if let Ok(user) = state.deezer.validate_arl(&arl).await {
            return Ok(Some(user));
        }
    }
    Ok(saved_user)
}

#[tauri::command]
pub async fn deezer_liked_tracks(state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    let user = deezer_status(state.clone()).await?.ok_or("Deezer: not logged in")?;
    state.deezer.liked_tracks(user.id).await
}

#[tauri::command]
pub async fn deezer_user_playlists(state: State<'_, AppState>) -> Result<Vec<PlaylistMeta>, String> {
    let user = deezer_status(state.clone()).await?.ok_or("Deezer: not logged in")?;
    state.deezer.user_playlists(user.id).await
}

#[tauri::command]
pub async fn deezer_chart(state: State<'_, AppState>, limit: Option<u32>) -> Result<Vec<Track>, String> {
    state.deezer.chart(limit.unwrap_or(30)).await
}

// ── VK Music commands ─────────────────────────────────────────────────

#[tauri::command]
pub async fn vk_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.vk.set_session(None, None).await;
    let mut cfg = state.config.lock().unwrap();
    cfg.vk_cookie = None;
    cfg.vk_user_id = None;
    cfg.vk_user = None;
    config::save(&app, &cfg)?;
    Ok(())
}

#[tauri::command]
pub async fn vk_web_login_start(app: AppHandle, _state: State<'_, AppState>) -> Result<(), String> {
    use tauri::webview::WebviewWindowBuilder;
    use tauri::WebviewUrl;
    // Start from VK's primary web domain so users get the same sign-in flow as in a desktop browser.
    let auth_url = "https://vk.com/";
    #[cfg(target_os = "android")]
    crate::android_bridge::open_auth("vk-auth", auth_url, "")?;
    #[cfg(not(target_os = "android"))]
    {
        let url = WebviewUrl::External(auth_url.parse().unwrap());
        WebviewWindowBuilder::new(&app, "vk-auth", url)
            .title("Yoxium — VK Музыка")
            .inner_size(760.0, 820.0)
            .build()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn vk_web_login_poll(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<crate::providers::vk::VkUser>, String> {
    #[cfg(target_os = "android")]
    let cookie = {
        if !crate::android_bridge::auth_open("vk-auth") { return Err("window_closed".into()); }
        crate::android_bridge::auth_cookies("vk-auth", "https://vk.com/")?.unwrap_or_default()
    };
    #[cfg(not(target_os = "android"))]
    let cookie = {
        let Some(window) = app.get_webview_window("vk-auth") else { return Err("window_closed".into()); };
        let mut cookie_parts = Vec::new();
        for origin in ["https://vk.com/", "https://vk.ru/"] {
            let url = tauri::Url::parse(origin).map_err(|e| e.to_string())?;
            for cookie in window.cookies_for_url(url).map_err(|e| e.to_string())? {
                let part = format!("{}={}", cookie.name(), cookie.value());
                let name = format!("{}=", cookie.name());
                cookie_parts.retain(|existing: &String| !existing.starts_with(&name));
                cookie_parts.push(part);
            }
        }
        cookie_parts.join("; ")
    };
    if cookie.is_empty() || !cookie.split(';').any(|p| p.trim().starts_with("remixsid=")) { return Ok(None); }
    let user = state.vk.validate_session(&cookie).await?;

    {
        let mut cfg = state.config.lock().unwrap();
        cfg.vk_cookie = Some(cookie);
        cfg.vk_user_id = Some(user.id);
        cfg.vk_user = Some(user.clone());
        config::save(&app, &cfg)?;
    }
    let _ = app.get_webview_window("vk-auth").map(|w| w.close());
    #[cfg(target_os = "android")]
    crate::android_bridge::close_auth("vk-auth");
    Ok(Some(user))
}

#[tauri::command]
pub async fn vk_status(state: State<'_, AppState>) -> Result<Option<crate::providers::vk::VkUser>, String> {
    if let Some(user) = state.vk.get_user().await {
        return Ok(Some(user));
    }
    let cookie = {
        let cfg = state.config.lock().unwrap();
        cfg.vk_cookie.clone()
    };
    if let Some(cookie) = cookie {
        if let Ok(user) = state.vk.validate_session(&cookie).await {
            return Ok(Some(user));
        }
    }
    Ok(None)
}

#[tauri::command]
pub async fn vk_liked_tracks(state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    state.vk.all_user_audio().await
}

#[tauri::command]
pub async fn vk_user_playlists(state: State<'_, AppState>) -> Result<Vec<PlaylistMeta>, String> {
    state.vk.user_playlists(50, 0).await
}

#[tauri::command]
pub async fn vk_set_like(
    state: State<'_, AppState>,
    audio_id: String,
    owner_id: String,
    like: bool,
) -> Result<(), String> {
    if like {
        state.vk.add_like(&audio_id, &owner_id).await
    } else {
        state.vk.remove_like(&audio_id, &owner_id).await
    }
}

// ── YouTube Music commands ───────────────────────────────────────────

#[tauri::command]
pub async fn ytmusic_set_cookie(
    app: AppHandle,
    state: State<'_, AppState>,
    cookie: String,
) -> Result<(), String> {
    let trimmed = cookie.trim().to_string();
    state.ytmusic.set_cookie(Some(trimmed.clone())).await;
    let mut cfg = state.config.lock().unwrap();
    cfg.ytmusic_cookie = Some(trimmed);
    config::save(&app, &cfg)?;
    Ok(())
}

#[tauri::command]
pub async fn ytmusic_logout(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.ytmusic.set_cookie(None).await;
    let mut cfg = state.config.lock().unwrap();
    cfg.ytmusic_cookie = None;
    config::save(&app, &cfg)?;
    Ok(())
}

#[tauri::command]
pub async fn ytmusic_oauth_start(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let port = state.media_port;
    use tauri::webview::WebviewWindowBuilder;
    use tauri::WebviewUrl;
    let auth_url = "https://music.youtube.com/";
    let script = format!(
        r#"(function(){{
  if (window.__yoxYtHook) return;
  window.__yoxYtHook = 1;
  function check() {{
    try {{
      const c = document.cookie || "";
      if ((c.indexOf("SAPISID=") !== -1 || c.indexOf("__Secure-3PAPISID=") !== -1 || c.indexOf("LOGIN_INFO=") !== -1) && !window.__yoxSent) {{
        window.__yoxSent = 1;
        const target = 'http://127.0.0.1:{port}/ytmusic-auth?cookie=' + encodeURIComponent(c);
        try {{ new Image().src = target; }} catch(e) {{}}
        setTimeout(function(){{ window.location.href = target; }}, 200);
      }}
    }} catch(e) {{}}
  }}
  setInterval(check, 1000);
  check();
}})();"#,
        port = port
    );
    #[cfg(target_os = "android")]
    crate::android_bridge::open_auth("ytmusic-auth", auth_url, &script)?;
    #[cfg(not(target_os = "android"))]
    {
        let url = WebviewUrl::External(auth_url.parse().unwrap());
        WebviewWindowBuilder::new(&app, "ytmusic-auth", url)
            .title("Yoxium — YouTube Music")
            .inner_size(760.0, 820.0)
            .initialization_script(&script)
            .build()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn ytmusic_oauth_poll(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<bool>, String> {
    let Some(cookie) = crate::media_server::take_ytmusic_cookie() else {
        #[cfg(target_os = "android")]
        if !crate::android_bridge::auth_open("ytmusic-auth") { return Err("window_closed".into()); }
        #[cfg(not(target_os = "android"))]
        if app.get_webview_window("ytmusic-auth").is_none() {
            return Err("window_closed".into());
        }
        return Ok(None);
    };

    let trimmed = cookie.trim().to_string();
    state.ytmusic.set_cookie(Some(trimmed.clone())).await;
    {
        let mut cfg = state.config.lock().unwrap();
        cfg.ytmusic_cookie = Some(trimmed);
        config::save(&app, &cfg)?;
    }
    let _ = app.get_webview_window("ytmusic-auth").map(|w| w.close());
    #[cfg(target_os = "android")]
    crate::android_bridge::close_auth("ytmusic-auth");
    Ok(Some(true))
}

#[tauri::command]
pub async fn ytmusic_status(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.config.lock().unwrap().ytmusic_cookie.is_some())
}

#[tauri::command]
pub async fn ytmusic_home_sections(
    state: State<'_, AppState>,
) -> Result<Vec<crate::providers::ytmusic::YtHomeSection>, String> {
    state.ytmusic.home_sections().await
}

#[tauri::command]
pub async fn ytmusic_liked_tracks(state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    state.ytmusic.liked_tracks().await
}

#[tauri::command]
pub async fn ytmusic_user_playlists(state: State<'_, AppState>) -> Result<Vec<PlaylistMeta>, String> {
    state.ytmusic.user_playlists().await
}

#[cfg(test)]
mod local_import_tests {
    use super::*;
    #[test]
    fn local_import_survives_restart_and_keeps_metadata_and_bytes() {
        use base64::Engine;
        let root = std::env::temp_dir().join(format!("yoxium-import-{}-{:?}", std::process::id(), std::thread::current().id()));
        let bytes = include_bytes!("../tests/fixtures/local.mp3");
        let data = base64::engine::general_purpose::STANDARD.encode(bytes);
        let imported = persist_local_audio(&root, "../Artist - Track.mp3".into(), data.clone()).unwrap();
        let restored: Track = serde_json::from_str(&serde_json::to_string(&imported).unwrap()).unwrap();
        let path = std::path::Path::new(restored.stream_ref["localPath"].as_str().unwrap());
        assert!(path.starts_with(&root));
        assert_eq!(std::fs::read(path).unwrap(), bytes);
        assert_eq!(restored.title, "Local import check");
        assert_eq!(restored.artist, "Yoxium test");
        assert!(restored.duration_ms >= 100 && restored.duration_ms < 1000);
        let again = persist_local_audio(&root, "../Artist - Track.mp3".into(), data).unwrap();
        assert_eq!(again.id, restored.id);
        assert!(persist_local_audio(&root, "song.exe".into(), "YQ==".into()).is_err());
        assert!(persist_local_audio(&root, "song.mp3".into(), "blob:old-session".into()).is_err());
        std::fs::remove_dir_all(root).unwrap();
    }
}

#[cfg(test)]
mod artifact_update_tests {
    use super::*;
    #[test]
    fn old_apk_is_not_an_update_even_when_desktop_releases_are_newer() {
        let history = json!([{"sha":"old-apk", "commit":{"message":"v0.5.0: Android", "committer":{"date":"2026-10-10"}}}]);
        assert!(update_from_history(&history,"0.6.11",None,"yoxium.apk").is_none());
    }
    #[test]
    fn newer_artifact_is_pinned_and_dismissal_is_scoped_to_its_revision() {
        let history = json!([{"sha":"new-apk", "commit":{"message":"v0.6.12: Android", "committer":{"date":"2026-10-20"}}}]);
        let update = update_from_history(&history,"0.6.11",Some("old-apk"),"yoxium.apk").unwrap();
        assert_eq!(update.download_url, "https://raw.githubusercontent.com/Yomkav2/yoxium/new-apk/yoxium.apk");
        assert!(update_from_history(&history,"0.6.11",Some("new-apk"),"yoxium.apk").is_none());
        assert!(update_from_history(&json!([]),"0.6.11",None,"yoxium.apk").is_none());
    }

    #[test]
    fn test_new_provider_folders() {
        assert_eq!(crate::download::provider_folder("deezer"), "Deezer");
        assert_eq!(crate::download::provider_folder("ytmusic"), "YouTube Music");
        assert_eq!(crate::download::provider_folder("vk"), "VK Music");
    }
}
