use crate::{community::{self, API, AGENT}, models::*, AppState};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tauri::{AppHandle, Emitter, Manager, State};

pub(crate) fn commit(app: &AppHandle, current: &mut Vec<Album>, next: Vec<Album>) -> Result<(), String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let temporary = directory.join(format!(".albums-{}.tmp", std::process::id()));
    std::fs::write(&temporary, serde_json::to_vec(&next).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(temporary, directory.join("albums.json")).map_err(|e| e.to_string())?;
    *current = next;
    let _ = app.emit("albums-updated", &*current);
    Ok(())
}

pub(crate) fn edit(app: &AppHandle, state: &AppState, id: &str, change: impl FnOnce(&mut Album) -> Result<(), String>) -> Result<Album, String> {
    let mut current = state.albums.lock().unwrap();
    let mut next = current.clone();
    let album = next.iter_mut().find(|a| a.id == id).ok_or("album_not_found")?;
    if album.subscription.as_ref().is_some_and(|s| s.enabled) { return Err("album_sync_locked".into()); }
    change(album)?;
    album.local_version += 1;
    if let Some(publication) = &mut album.publication { if publication.sync_enabled { publication.dirty = true; } }
    let result = album.clone();
    commit(app, &mut current, next)?;
    Ok(result)
}

#[tauri::command]
pub fn album_update(app: AppHandle, state: State<'_, AppState>, id: String, name: String, cover: Option<String>) -> Result<Album, String> {
    if name.trim().is_empty() || name.chars().count() > 200 || cover.as_ref().is_some_and(|c| c.len() > 700000) { return Err("invalid_album".into()); }
    edit(&app, &state, &id, |a| { a.name = name.trim().into(); a.cover = cover; Ok(()) })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Published { id: String, url: String, revision: u64, owner_id: String }

async fn publish_snapshot(app: &AppHandle, state: &AppState, album: &Album, sync: bool, automatic: bool) -> Result<Album, String> {
    if album.subscription.as_ref().is_some_and(|s| s.enabled) { return Err("album_sync_locked".into()); }
    if album.tracks.iter().any(|t| !matches!(t.provider.as_str(), "yandex" | "soundcloud" | "spotify")) { return Err("local_tracks_not_shareable".into()); }
    let token = {
        let cfg = state.config.lock().unwrap();
        if automatic && album.publication.as_ref().is_some_and(|p| cfg.yoxium_user.as_ref().map(|u| &u.discord_id) != Some(&p.owner_id)) { return Err("album_owner_required".into()); }
        cfg.yoxium_token.clone().ok_or("login_required")?
    };
    let tracks: Vec<_> = album.tracks.iter().map(|t| serde_json::json!({"id":t.id,"provider":t.provider,"title":t.title,"artist":t.artist,"durationMs":t.duration_ms,"cover":t.cover,"permalink":t.permalink})).collect();
    let body = serde_json::json!({"sourceId":album.id,"title":album.name,"cover":album.cover,"tracks":tracks,"syncEnabled":sync});
    let sent = state.http.post(format!("{API}/albums")).header(reqwest::header::USER_AGENT, AGENT).bearer_auth(&token).json(&body).send().await.map_err(|_| "community_unavailable")?;
    let result: Published = community::authorized_response(app, state, &token, sent).await?;
    if community::share_id(&result.url)? != result.id { return Err("community_invalid_response".into()); }
    let mut current = state.albums.lock().unwrap();
    let mut next = current.clone();
    let saved = next.iter_mut().find(|a| a.id == album.id).ok_or("album_not_found")?;
    let dirty = sync && saved.local_version != album.local_version;
    saved.publication = Some(AlbumPublication { id: result.id, url: result.url, owner_id: result.owner_id, revision: result.revision, sync_enabled: sync, dirty });
    // Publishing a detached imported copy makes it the new author's own album.
    saved.subscription = None;
    saved.local_version += 1;
    let updated = saved.clone();
    commit(app, &mut current, next)?;
    Ok(updated)
}

async fn pause_publication(app: &AppHandle, state: &AppState, album: &Album) -> Result<Album, String> {
    let publication = album.publication.as_ref().ok_or("invalid_album")?;
    let token = state.config.lock().unwrap().yoxium_token.clone().ok_or("login_required")?;
    let sent = state.http.post(format!("{API}/albums/{}/sync", publication.id)).header(reqwest::header::USER_AGENT, AGENT).bearer_auth(&token).json(&serde_json::json!({"syncEnabled":false})).send().await.map_err(|_| "community_unavailable")?;
    let result: Published = community::authorized_response(app, state, &token, sent).await?;
    let mut current = state.albums.lock().unwrap(); let mut next = current.clone();
    let saved = next.iter_mut().find(|a| a.id == album.id).ok_or("album_not_found")?;
    if let Some(publication) = &mut saved.publication { publication.sync_enabled = false; publication.dirty = false; publication.revision = result.revision; }
    saved.local_version += 1; let updated = saved.clone(); commit(app, &mut current, next)?; Ok(updated)
}

#[tauri::command]
pub async fn album_publish(app: AppHandle, state: State<'_, AppState>, id: String, sync_enabled: bool, copy_link: Option<bool>) -> Result<serde_json::Value, String> {
    let _gate = state.album_sync_gate.lock().await;
    let album = state.albums.lock().unwrap().iter().find(|a| a.id == id).cloned().ok_or("album_not_found")?;
    let updated = if !copy_link.unwrap_or(true) && !sync_enabled && album.publication.is_some() { pause_publication(&app, &state, &album).await? } else { publish_snapshot(&app, &state, &album, sync_enabled, false).await? };
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let url = updated.publication.as_ref().unwrap().url.clone();
    let copied = copy_link.unwrap_or(true) && app.clipboard().write_text(url.clone()).is_ok();
    Ok(serde_json::json!({"album":updated,"url":url,"copied":copied}))
}

fn from_preview(preview: SharedPreview) -> Result<Album, String> {
    if preview.shared.kind != "album" { return Err("invalid_album".into()); }
    let author = preview.shared.author.ok_or("community_invalid_response")?;
    Ok(Album { id: format!("shared-album-{}", preview.shared.id), name: preview.detail.meta.title, cover: preview.detail.meta.cover, tracks: preview.detail.tracks, local_version: 1, publication: None,
        subscription: Some(AlbumSubscription { id: preview.shared.id, revision: preview.shared.revision, enabled: true, sync_active: preview.shared.sync_enabled, author, missing: false }) })
}

#[tauri::command]
pub async fn shared_album_import(app: AppHandle, state: State<'_, AppState>, link: String) -> Result<Album, String> {
    let mut imported = from_preview(community::shared_fetch(state.clone(), link).await?)?;
    let mut current = state.albums.lock().unwrap();
    let mut next = current.clone();
    if let Some(previous) = next.iter().find(|a| a.id == imported.id) { imported.local_version = previous.local_version + 1; }
    next.retain(|a| a.id != imported.id); next.insert(0, imported.clone());
    commit(&app, &mut current, next)?;
    Ok(imported)
}

#[tauri::command]
pub async fn album_subscription_set(app: AppHandle, state: State<'_, AppState>, id: String, enabled: bool) -> Result<Album, String> {
    if !enabled {
        let mut current = state.albums.lock().unwrap(); let mut next = current.clone();
        let album = next.iter_mut().find(|a| a.id == id).ok_or("album_not_found")?;
        let source = album.subscription.as_mut().ok_or("invalid_album")?; source.enabled = false; album.local_version += 1;
        let updated = album.clone(); commit(&app, &mut current, next)?; return Ok(updated);
    }
    let _gate = state.album_sync_gate.lock().await;
    let original = state.albums.lock().unwrap().iter().find(|a| a.id == id).cloned().ok_or("album_not_found")?;
    let source = original.subscription.as_ref().ok_or("invalid_album")?;
    let latest = if enabled { Some(from_preview(community::shared_fetch(state.clone(), source.id.clone()).await?)?) } else { None };
    let mut current = state.albums.lock().unwrap();
    let mut next = current.clone();
    let album = next.iter_mut().find(|a| a.id == id).ok_or("album_not_found")?;
    if let Some(latest) = latest { album.name = latest.name; album.cover = latest.cover; album.tracks = latest.tracks; album.subscription = latest.subscription; }
    if let Some(source) = &mut album.subscription { source.enabled = enabled; }
    album.local_version += 1;
    let updated = album.clone(); commit(&app, &mut current, next)?; Ok(updated)
}

fn apply_subscription(saved: &mut Album, latest: Option<Album>, revision: u64) -> bool {
    let Some(source) = &saved.subscription else { return false; };
    if !source.enabled { return false; }
    if let Some(latest) = latest {
        if latest.subscription.as_ref().map(|s| &s.id) != Some(&source.id) { return false; }
        saved.name = latest.name; saved.cover = latest.cover; saved.tracks = latest.tracks; saved.subscription = latest.subscription;
    } else if let Some(source) = &mut saved.subscription { source.revision = revision; source.sync_active = false; }
    saved.local_version += 1;
    true
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Version { revision: u64, sync_enabled: bool }
#[derive(Serialize)]
pub struct SyncResult { pub albums: Vec<Album>, pub errors: BTreeMap<String, String> }

pub async fn sync_all(app: &AppHandle, state: &AppState) -> Result<SyncResult, String> {
    let snapshot = state.albums.lock().unwrap().clone();
    let account = state.config.lock().unwrap().yoxium_user.as_ref().map(|u| u.discord_id.clone());
    let mut errors = BTreeMap::new();
    for snapshot_album in snapshot {
        let Ok(_gate) = state.album_sync_gate.try_lock() else { continue; };
        let Some(album) = state.albums.lock().unwrap().iter().find(|a| a.id == snapshot_album.id).cloned() else { continue; };
        if let Some(publication) = &album.publication {
            if publication.sync_enabled && publication.dirty {
                if account.as_deref() != Some(publication.owner_id.as_str()) { errors.insert(album.id.clone(), "album_owner_required".into()); }
                else if let Err(error) = publish_snapshot(app, state, &album, true, true).await { errors.insert(album.id.clone(), error); }
            }
        }
        let Some(source) = &album.subscription else { continue; };
        if !source.enabled { continue; }
        let update = async {
            let sent = state.http.get(format!("{API}/albums/{}/version", source.id)).header(reqwest::header::USER_AGENT, AGENT).send().await.map_err(|_| "community_unavailable")?;
            let version: Version = community::response(sent).await?;
            if version.revision == source.revision && version.sync_enabled == source.sync_active { return Ok(None); }
            if !version.sync_enabled { return Ok(Some((None, version))); }
            let detail = community::shared_fetch(app.state::<AppState>(), source.id.clone()).await?;
            let latest = from_preview(detail)?;
            Ok::<_,String>(Some((Some(latest), version)))
        }.await;
        match update {
            Ok(Some((latest, version))) => {
                let mut current = state.albums.lock().unwrap(); let mut next = current.clone();
                if let Some(saved) = next.iter_mut().find(|a| a.id == album.id) {
                    if !apply_subscription(saved, latest, version.revision) { continue; }
                    if let Err(error) = commit(app, &mut current, next) { errors.insert(album.id.clone(), error); }
                }
            }
            Ok(None) => {},
            Err(error) => {
                if error == "share_not_found" {
                    let mut current = state.albums.lock().unwrap(); let mut next = current.clone();
                    if let Some(saved) = next.iter_mut().find(|a| a.id == album.id) {
                        if let Some(source) = &mut saved.subscription { source.enabled = false; source.sync_active = false; source.missing = true; }
                        saved.local_version += 1; let _ = commit(app, &mut current, next);
                    }
                }
                errors.insert(album.id.clone(), error);
            }
        }
    }
    let result = SyncResult { albums: state.albums.lock().unwrap().clone(), errors };
    let _ = app.emit("album-sync-status", &result.errors);
    Ok(result)
}

#[tauri::command]
pub async fn album_sync_tick(app: AppHandle, state: State<'_,AppState>) -> Result<SyncResult,String> { sync_all(&app, &state).await }

pub async fn delete_album(app: &AppHandle, state: &AppState, id: &str) -> Result<(),String> {
    let _gate = state.album_sync_gate.lock().await;
    let album = state.albums.lock().unwrap().iter().find(|a| a.id == id).cloned().ok_or("album_not_found")?;
    if let Some(publication) = album.publication {
        let (token, account) = { let cfg = state.config.lock().unwrap(); (cfg.yoxium_token.clone().ok_or("login_required")?, cfg.yoxium_user.as_ref().map(|u| u.discord_id.clone())) };
        if account.as_deref() != Some(publication.owner_id.as_str()) { return Err("album_owner_required".into()); }
        let sent = state.http.delete(format!("{API}/albums/{}", publication.id)).header(reqwest::header::USER_AGENT, AGENT).bearer_auth(&token).send().await.map_err(|_| "community_unavailable")?;
        community::authorized_response::<serde_json::Value>(app, state, &token, sent).await?;
    }
    let mut current = state.albums.lock().unwrap(); let next = current.iter().filter(|a| a.id != id).cloned().collect(); commit(app, &mut current, next)
}

#[tauri::command]
pub async fn album_cover_read(path: String) -> Result<String,String> {
    tokio::task::spawn_blocking(move || read_cover(path)).await.map_err(|_| "invalid_cover".to_string())?
}
fn read_cover(path: String) -> Result<String,String> {
    use std::io::Read;
    use base64::Engine;
    let metadata = std::fs::metadata(&path).map_err(|_| "invalid_cover")?;
    if !metadata.is_file() || metadata.len() > 10 * 1024 * 1024 { return Err("invalid_cover".into()); }
    let file = std::fs::File::open(path).map_err(|_| "invalid_cover")?;
    let metadata = file.metadata().map_err(|_| "invalid_cover")?;
    if !metadata.is_file() || metadata.len() > 10 * 1024 * 1024 { return Err("invalid_cover".into()); }
    let mut bytes = Vec::new(); file.take(10 * 1024 * 1024 + 1).read_to_end(&mut bytes).map_err(|_| "invalid_cover")?;
    if bytes.len() > 10 * 1024 * 1024 { return Err("invalid_cover".into()); }
    let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { "image/png" } else if bytes.starts_with(b"\xff\xd8\xff") { "image/jpeg" } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") { "image/gif" } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") { "image/webp" } else { return Err("invalid_cover".into()); };
    Ok(format!("data:{mime};base64,{}",base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn imported() -> Album {
        serde_json::from_value(serde_json::json!({"id":"copy","name":"Original","tracks":[{"id":"a","provider":"yandex","title":"A","artist":"Artist","streamRef":{}}],"subscription":{"id":"abcdefghijklmnopqrstuv","revision":1,"enabled":true,"syncActive":true,"author":{"id":"101","name":"Author","profileUrl":"https://yoxi-hub.fun/u/101"}}})).unwrap()
    }
    #[test]
    fn detached_copy_is_never_overwritten_by_original_updates() {
        let mut copy = imported(); copy.name = "My version".into(); copy.subscription.as_mut().unwrap().enabled = false;
        assert!(!apply_subscription(&mut copy, Some(imported()), 2));
        assert_eq!(copy.name, "My version"); assert_eq!(copy.local_version, 0);
    }
    #[test]
    fn pause_preserves_contents_and_resume_applies_the_complete_new_version() {
        let mut copy = imported();
        assert!(apply_subscription(&mut copy, None, 2));
        assert_eq!(copy.tracks.len(), 1); assert_eq!(copy.subscription.as_ref().unwrap().revision, 2);
        assert!(!copy.subscription.as_ref().unwrap().sync_active);
        let mut latest = imported(); latest.name = "Renamed".into(); latest.tracks.clear(); latest.subscription.as_mut().unwrap().revision = 3;
        assert!(apply_subscription(&mut copy, Some(latest), 3));
        assert_eq!(copy.name, "Renamed"); assert!(copy.tracks.is_empty()); assert!(copy.subscription.as_ref().unwrap().sync_active);
    }
    #[test]
    fn cover_reader_accepts_images_and_rejects_text_directories_and_oversized_files() {
        let folder = std::env::temp_dir().join(format!("yoxium-cover-test-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let image = folder.join("cover.jpg");
        std::fs::write(&image, include_bytes!("../../src/assets/rpc_icon.jpg")).unwrap();
        assert!(read_cover(image.to_string_lossy().into()).unwrap().starts_with("data:image/jpeg;base64,"));
        let text = folder.join("private.txt"); std::fs::write(&text, b"not an image").unwrap();
        assert!(read_cover(text.to_string_lossy().into()).is_err());
        assert!(read_cover(folder.to_string_lossy().into()).is_err());
        let big = folder.join("oversized.jpg"); let file = std::fs::File::create(&big).unwrap();
        file.set_len(10*1024*1024+1).unwrap(); drop(file);
        assert!(read_cover(big.to_string_lossy().into()).is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }
    #[test]
    fn another_album_cannot_replace_a_subscription() {
        let mut copy = imported(); let mut other = imported(); other.subscription.as_mut().unwrap().id = "another".into();
        assert!(!apply_subscription(&mut copy, Some(other), 2)); assert_eq!(copy.name, "Original");
    }
}
