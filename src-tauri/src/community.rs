use crate::{models::{PlaylistDetail, PlaylistMeta, Track, ShareAuthor, SharedInfo, SharedPreview}, AppState};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

fn save_shared(app: &AppHandle, list: &[PlaylistDetail]) -> Result<(), String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let temporary = directory.join(format!(".shared-playlists-{}.tmp", std::process::id()));
    let bytes = serde_json::to_vec(list).map_err(|e| e.to_string())?;
    std::fs::write(&temporary, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&temporary, directory.join("shared_playlists.json")).map_err(|e| e.to_string())
}

pub async fn playback_track(state: &AppState, track: &Track) -> Result<Track, String> {
    if track.provider == "soundcloud" && track.stream_ref.get("shared").and_then(|v| v.as_bool()) == Some(true) {
        let token = state.config.lock().unwrap().soundcloud_token.clone();
        state.sc.tracks_by_ids(&[track.id.clone()], token.as_deref()).await?.into_iter().next().ok_or_else(|| "shared_track_unavailable".into())
    } else { Ok(track.clone()) }
}

pub(crate) const AGENT: &str = concat!("Yoxium/", env!("CARGO_PKG_VERSION"));
pub(crate) const API: &str = "https://www.yoxi-hub.fun/api/yoxium/community";

pub fn share_id(link: &str) -> Result<String, String> {
    let valid = |id: &str| id.len() == 22 && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-');
    if valid(link) { return Ok(link.to_string()); }
    let url = reqwest::Url::parse(link.trim()).map_err(|_| "invalid_share_link")?;
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() { return Err("invalid_share_link".into()); }
    let id = if url.scheme() == "yoxium" && matches!(url.host_str(), Some("liked" | "album")) {
        url.path().trim_start_matches('/')
    } else if url.scheme() == "https" && matches!(url.host_str(), Some("yoxi-hub.fun" | "www.yoxi-hub.fun")) && url.port_or_known_default() == Some(443) {
        url.path().strip_prefix("/yoxium/liked/").or_else(|| url.path().strip_prefix("/yoxium/album/")).ok_or("invalid_share_link")?
    } else { return Err("invalid_share_link".into()); };
    if !valid(id) { return Err("invalid_share_link".into()); }
    Ok(id.into())
}

pub(crate) async fn response<T: serde::de::DeserializeOwned>(response: reqwest::Response) -> Result<T, String> {
    let status = response.status();
    if !status.is_success() {
        let body = response.json::<serde_json::Value>().await.unwrap_or_default();
        return Err(response_error(status.as_u16(), body["error"].as_str()).into());
    }
    response.json().await.map_err(|_| "community_invalid_response".into())
}

fn response_error(status: u16, code: Option<&str>) -> &'static str {
    match (status, code) {
        (401, Some("session_expired")) => "session_expired",
        (401, Some("login_required")) => "login_required",
        (403, Some("premium_required")) => "premium_required",
        (403, Some("album_owner_required")) => "album_owner_required",
        (404, _) => "share_not_found",
        (429, _) => "rate_limited",
        _ => "community_unavailable",
    }
}

pub(crate) async fn authorized_response<T: serde::de::DeserializeOwned>(app: &AppHandle, state: &AppState, token: &str, sent: reqwest::Response) -> Result<T, String> {
    let result = response(sent).await;
    if matches!(result.as_ref().err().map(String::as_str), Some("login_required" | "session_expired")) {
        crate::yoxium_premium::invalidate_session(app, state, token);
    }
    result
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedLibrary {
 pub id: String, pub provider: String, pub title: String, pub tracks: Vec<Track>,
 #[serde(default = "liked_kind")] pub kind: String,
 #[serde(default)] pub cover: Option<String>, #[serde(default)] pub author: Option<ShareAuthor>,
 #[serde(default)] pub revision: u64, #[serde(default)] pub sync_enabled: bool,
}
fn liked_kind() -> String { "liked".into() }

#[tauri::command]
pub async fn shared_publish(app: AppHandle, state: State<'_, AppState>, provider: String, tracks: Vec<Track>) -> Result<serde_json::Value, String> {
    if !matches!(provider.as_str(), "yandex" | "soundcloud" | "spotify") || tracks.is_empty() || tracks.len() > 20000 || tracks.iter().any(|track| track.provider != provider) { return Err("invalid_tracks".into()); }
    let token = state.config.lock().unwrap().yoxium_token.clone().ok_or("login_required")?;
    // Explicit public metadata whitelist: provider tokens and stream refs stay local.
    let tracks: Vec<_> = tracks.into_iter().map(|t| serde_json::json!({"id":t.id,"provider":t.provider,"title":t.title,"artist":t.artist,"durationMs":t.duration_ms,"cover":t.cover,"permalink":t.permalink})).collect();
    let sent = state.http.post(format!("{API}/shares")).header(reqwest::header::USER_AGENT, AGENT).bearer_auth(&token).json(&serde_json::json!({"provider":provider,"tracks":tracks})).send().await.map_err(|_| "community_unavailable")?;
    let mut result: serde_json::Value = authorized_response(&app, &state, &token, sent).await?;
    let url = result["url"].as_str().ok_or("community_invalid_response")?;
    share_id(url)?;
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let copied = app.clipboard().write_text(url.to_string()).is_ok();
    result["copied"] = serde_json::json!(copied);
    Ok(result)
}

#[tauri::command]
pub async fn shared_fetch(state: State<'_, AppState>, link: String) -> Result<SharedPreview, String> {
    let id = share_id(&link)?;
    let sent = state.http.get(format!("{API}/shares/{id}")).header(reqwest::header::USER_AGENT, AGENT).send().await.map_err(|_| "community_unavailable")?;
    let mut library: SharedLibrary = response(sent).await?;
    let album = library.kind == "album";
    if library.id != id || library.tracks.len() > 20000 || (!album && (library.kind != "liked" || !matches!(library.provider.as_str(), "yandex" | "soundcloud" | "spotify"))) || library.tracks.iter().any(|t| !matches!(t.provider.as_str(), "yandex" | "soundcloud" | "spotify") || (!album && t.provider != library.provider)) { return Err("community_invalid_response".into()); }
    if let Some(author) = &mut library.author {
        if author.id.is_empty() || author.id.len() > 32 || !author.id.bytes().all(|c| c.is_ascii_digit()) { return Err("community_invalid_response".into()); }
        author.profile_url = format!("https://yoxi-hub.fun/u/{}", author.id);
    }
    for track in &mut library.tracks { track.stream_ref = serde_json::json!({"shared":true}); track.liked = false; }
    let cover = library.cover.or_else(|| library.tracks.first().and_then(|t| t.cover.clone()));
    Ok(SharedPreview { detail: PlaylistDetail { meta: PlaylistMeta { id: format!("share-{id}"), provider: "local".into(), title: library.title, track_count: library.tracks.len() as u64, cover }, tracks: library.tracks }, shared: SharedInfo { id, kind: library.kind, author: library.author, revision: library.revision, sync_enabled: library.sync_enabled } })
}

#[tauri::command]
pub fn shared_list(state: State<'_, AppState>) -> Vec<PlaylistMeta> {
    state.shared_playlists.lock().unwrap().iter().map(|p| p.meta.clone()).collect()
}

#[tauri::command]
pub async fn shared_import(app: AppHandle, state: State<'_, AppState>, link: String) -> Result<PlaylistMeta, String> {
    let detail = shared_fetch(state.clone(), link).await?.detail;
    let meta = detail.meta.clone();
    let mut list = state.shared_playlists.lock().unwrap();
    let mut next = list.clone();
    next.retain(|p| p.meta.id != meta.id); next.insert(0, detail);
    save_shared(&app, &next)?;
    *list = next;
    Ok(meta)
}

#[tauri::command]
pub fn shared_remove(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut list = state.shared_playlists.lock().unwrap();
    let next: Vec<_> = list.iter().filter(|p| p.meta.id != id).cloned().collect();
    let mut pins: Vec<PlaylistMeta> = crate::config::load_json(&app, "pinned_playlists.json").unwrap_or_default();
    let previous = pins.len();
    pins.retain(|p| !(p.provider == "local" && p.id == id));
    if pins.len() != previous { crate::config::save_json(&app, "pinned_playlists.json", &pins)?; }
    save_shared(&app, &next)?;
    *list = next;
    Ok(())
}

#[tauri::command]
pub async fn community_sync(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let token = state.config.lock().unwrap().yoxium_token.clone();
    let Some(token) = token else { return Ok(()); };
    let days = state.stats.lock().unwrap().days.clone();
    let sent = state.http.post(format!("{API}/stats")).header(reqwest::header::USER_AGENT, AGENT).bearer_auth(&token).json(&serde_json::json!({"days":days})).send().await.map_err(|_| "community_unavailable")?;
    authorized_response::<serde_json::Value>(&app, &state, &token, sent).await.map(|_| ())
}

#[tauri::command]
pub async fn community_leaderboard(state: State<'_, AppState>, period: String) -> Result<serde_json::Value, String> {
    if !matches!(period.as_str(), "all-time" | "year" | "month" | "week" | "day") { return Err("invalid_period".into()); }
    let user = state.config.lock().unwrap().yoxium_user.as_ref().map(|u| u.discord_id.clone());
    let mut request = state.http.get(format!("{API}/leaderboard")).header(reqwest::header::USER_AGENT, AGENT).query(&[("period", period)]);
    if let Some(user) = user { request = request.query(&[("user", user)]); }
    response(request.send().await.map_err(|_| "community_unavailable")?).await
}

#[tauri::command]
pub fn shared_initial_link(app: AppHandle) -> Option<String> {
    #[cfg(desktop)] {
        use tauri_plugin_deep_link::DeepLinkExt;
        return app.deep_link().get_current().ok().flatten().unwrap_or_default().iter().find_map(|url| share_id(url.as_str()).ok());
    }
    #[cfg(not(desktop))] { let _ = app; None }
}

#[cfg(test)]
mod tests {
    #[test]
    fn gateway_failures_do_not_invalidate_sessions_or_premium() {
        assert_eq!(super::response_error(401, Some("session_expired")), "session_expired");
        assert_eq!(super::response_error(403, Some("premium_required")), "premium_required");
        for status in [401,403,502,503] {
            assert_eq!(super::response_error(status, None), "community_unavailable");
        }
    }
    #[test]
    fn share_links_cannot_redirect_native_requests_to_other_hosts() {
        let id = "abcdefghijklmnopqrstuv";
        assert_eq!(super::share_id(&format!("https://yoxi-hub.fun/yoxium/liked/{id}")).unwrap(), id);
        assert_eq!(super::share_id(&format!("yoxium://liked/{id}")).unwrap(), id);
        for link in ["http://127.0.0.1/yoxium/liked/abcdefghijklmnopqrstuv", "https://yoxi-hub.fun.attacker.com/yoxium/liked/abcdefghijklmnopqrstuv", "https://attacker@yoxi-hub.fun/yoxium/liked/abcdefghijklmnopqrstuv", "yoxium://liked/../../etc/passwd", "yoxium://liked/abcdefghijklmnopqrstuv?token=secret"] { assert!(super::share_id(link).is_err()); }
    }
}
