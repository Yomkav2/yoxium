use crate::models::{ArtistRef, PlaylistDetail, PlaylistMeta, Track};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Arc;
use tokio::sync::Mutex;

const VK_API: &str = "https://api.vk.com/method";
const KATE_UA: &str = "KateMobileAndroid/108-542 (Android 11; SDK 30; arm64-v8a; samsung SM-G988N; ru)";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VkUser {
    pub id: u64,
    pub name: String,
    pub photo: Option<String>,
}

#[derive(Clone)]
pub struct VkProvider {
    http: reqwest::Client,
    token: Arc<Mutex<Option<String>>>,
    user_id: Arc<Mutex<Option<u64>>>,
    user: Arc<Mutex<Option<VkUser>>>,
}

impl VkProvider {
    pub fn new(http: reqwest::Client, token: Option<String>, user_id: Option<u64>) -> Self {
        Self {
            http,
            token: Arc::new(Mutex::new(token)),
            user_id: Arc::new(Mutex::new(user_id)),
            user: Arc::new(Mutex::new(None)),
        }
    }

    pub async fn set_credentials(&self, token: Option<String>, user_id: Option<u64>) {
        *self.token.lock().await = token;
        *self.user_id.lock().await = user_id;
        *self.user.lock().await = None;
    }

    pub async fn get_token(&self) -> Option<String> {
        self.token.lock().await.clone()
    }

    pub async fn get_user_id(&self) -> Option<u64> {
        self.user_id.lock().await.clone()
    }

    pub async fn get_user(&self) -> Option<VkUser> {
        self.user.lock().await.clone()
    }

    async fn call_vk(&self, method: &str, params: &[(&str, &str)]) -> Result<Value, String> {
        let token_guard = self.token.lock().await;
        let token = token_guard
            .as_ref()
            .ok_or_else(|| "VK Music: token not configured in Settings".to_string())?;

        let mut form = vec![
            ("access_token", token.as_str()),
            ("v", "5.199"),
        ];
        form.extend_from_slice(params);

        let resp: Value = self
            .http
            .post(format!("{VK_API}/{method}"))
            .header("User-Agent", KATE_UA)
            .form(&form)
            .send()
            .await
            .map_err(|e| format!("VK request failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("VK parse error: {e}"))?;

        if let Some(err) = resp.get("error") {
            let code = err["error_code"].as_i64().unwrap_or(0);
            let msg = err["error_msg"].as_str().unwrap_or("unknown VK error");
            return Err(format!("VK API error {code}: {msg}"));
        }

        Ok(resp)
    }

    /// Validates VK token and retrieves user info via `users.get`
    pub async fn validate_token(&self, token: &str) -> Result<VkUser, String> {
        let trimmed = token.trim();
        if trimmed.is_empty() {
            return Err("Empty VK token".into());
        }

        let resp: Value = self
            .http
            .post(format!("{VK_API}/users.get"))
            .header("User-Agent", KATE_UA)
            .form(&[
                ("access_token", trimmed),
                ("fields", "photo_200"),
                ("v", "5.199"),
            ])
            .send()
            .await
            .map_err(|e| format!("VK request failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("VK parse error: {e}"))?;

        if let Some(err) = resp.get("error") {
            let code = err["error_code"].as_i64().unwrap_or(0);
            let msg = err["error_msg"].as_str().unwrap_or("unknown VK error");
            return Err(format!("VK API error {code}: {msg}"));
        }

        let user_obj = resp["response"]
            .as_array()
            .and_then(|arr| arr.first())
            .ok_or_else(|| "User not found in VK response".to_string())?;

        let id = user_obj["id"].as_u64().unwrap_or(0);
        let first_name = user_obj["first_name"].as_str().unwrap_or("");
        let last_name = user_obj["last_name"].as_str().unwrap_or("");
        let name = format!("{first_name} {last_name}").trim().to_string();
        let photo = user_obj["photo_200"].as_str().map(String::from);

        let user = VkUser { id, name, photo };
        *self.user.lock().await = Some(user.clone());
        *self.token.lock().await = Some(trimmed.to_string());
        *self.user_id.lock().await = Some(id);

        Ok(user)
    }

    /// Search for audio tracks
    pub async fn search(&self, query: &str, count: u32, offset: u32) -> Result<Vec<Track>, String> {
        let count_str = count.to_string();
        let offset_str = offset.to_string();
        let params = [
            ("q", query),
            ("count", count_str.as_str()),
            ("offset", offset_str.as_str()),
            ("sort", "2"),
        ];

        let res = self.call_vk("audio.search", &params).await?;
        parse_vk_items(&res["response"]["items"])
    }

    /// Get user's personal audio library
    pub async fn user_audio(&self, count: u32, offset: u32) -> Result<Vec<Track>, String> {
        self.user_audio_page(count, offset).await
    }

    async fn user_audio_page(&self, count: u32, offset: u32) -> Result<Vec<Track>, String> {
        let count_str = count.to_string();
        let offset_str = offset.to_string();
        let uid = self.user_id.lock().await.unwrap_or(0);
        let uid_str = uid.to_string();

        let mut params = vec![
            ("count", count_str.as_str()),
            ("offset", offset_str.as_str()),
        ];
        if uid > 0 {
            params.push(("owner_id", uid_str.as_str()));
        }

        let res = self.call_vk("audio.get", &params).await?;
        let response = &res["response"];
        let mut tracks = if let Some(items) = response["items"].as_array() {
            parse_vk_items(&Value::Array(items.clone()))?
        } else if let Some(items) = response.as_array() {
            parse_vk_items(&Value::Array(items.iter().skip(1).cloned().collect()))?
        } else {
            Vec::new()
        };
        for t in &mut tracks {
            t.liked = true;
        }
        Ok(tracks)
    }

    /// Load the complete liked library in bounded pages. VK's audio.get response
    /// is capped at 100 items per request even when the account has more tracks.
    pub async fn all_user_audio(&self) -> Result<Vec<Track>, String> {
        const PAGE_SIZE: u32 = 100;
        const MAX_TRACKS: usize = 20_000;
        let mut tracks = Vec::new();
        let mut seen = std::collections::HashSet::new();
        let mut offset = 0;
        loop {
            let page = self.user_audio_page(PAGE_SIZE, offset).await?;
            let page_len = page.len();
            for track in page {
                if seen.insert(track.id.clone()) {
                    tracks.push(track);
                }
            }
            if page_len < PAGE_SIZE as usize || tracks.len() >= MAX_TRACKS {
                tracks.truncate(MAX_TRACKS);
                break;
            }
            offset = offset.saturating_add(page_len as u32);
        }
        Ok(tracks)
    }

    /// Get user's audio playlists
    pub async fn user_playlists(&self, count: u32, offset: u32) -> Result<Vec<PlaylistMeta>, String> {
        let count_str = count.to_string();
        let offset_str = offset.to_string();
        let uid = self.user_id.lock().await.unwrap_or(0);
        let uid_str = uid.to_string();

        let mut params = vec![
            ("count", count_str.as_str()),
            ("offset", offset_str.as_str()),
        ];
        if uid > 0 {
            params.push(("owner_id", uid_str.as_str()));
        }

        let res = self.call_vk("audio.getPlaylists", &params).await?;
        let empty = Vec::new();
        let items = res["response"]["items"].as_array().unwrap_or(&empty);
        let mut list = Vec::new();

        for it in items {
            let id = it["id"].to_string();
            let owner_id = it["owner_id"].to_string();
            let title = it["title"].as_str().unwrap_or("VK Playlist").to_string();
            let track_count = it["count"].as_u64().unwrap_or(0);
            let cover = it["photo"]["photo_600"]
                .as_str()
                .or_else(|| it["photo"]["photo_300"].as_str())
                .or_else(|| it["thumbs"][0]["photo_600"].as_str())
                .map(String::from);

            list.push(PlaylistMeta {
                id: format!("{owner_id}_{id}"),
                provider: "vk".into(),
                title,
                track_count,
                cover,
            });
        }

        Ok(list)
    }

    /// Fetch playlist details and tracks
    pub async fn playlist(&self, id: &str) -> Result<PlaylistDetail, String> {
        let parts: Vec<&str> = id.split('_').collect();
        if parts.len() < 2 {
            return Err("Invalid VK playlist ID format (expected owner_id_playlist_id)".into());
        }
        let owner_id = parts[0];
        let playlist_id = parts[1];

        // 1. Get playlist metadata
        let meta_res = self
            .call_vk(
                "audio.getPlaylistById",
                &[("owner_id", owner_id), ("playlist_id", playlist_id)],
            )
            .await?;

        let meta_obj = &meta_res["response"];
        let title = meta_obj["title"].as_str().unwrap_or("VK Playlist").to_string();
        let track_count = meta_obj["count"].as_u64().unwrap_or(0);
        let cover = meta_obj["photo"]["photo_600"]
            .as_str()
            .or_else(|| meta_obj["photo"]["photo_300"].as_str())
            .map(String::from);

        // 2. Get tracks in playlist
        let tracks_res = self
            .call_vk(
                "audio.get",
                &[
                    ("owner_id", owner_id),
                    ("playlist_id", playlist_id),
                    ("count", "100"),
                ],
            )
            .await?;

        let tracks = parse_vk_items(&tracks_res["response"]["items"])?;

        Ok(PlaylistDetail {
            meta: PlaylistMeta {
                id: id.to_string(),
                provider: "vk".into(),
                title,
                track_count,
                cover,
            },
            tracks,
        })
    }

    /// Add track to user's favorites
    pub async fn add_like(&self, audio_id: &str, owner_id: &str) -> Result<(), String> {
        self.call_vk(
            "audio.add",
            &[("audio_id", audio_id), ("owner_id", owner_id)],
        )
        .await?;
        Ok(())
    }

    /// Remove track from user's favorites
    pub async fn remove_like(&self, audio_id: &str, owner_id: &str) -> Result<(), String> {
        self.call_vk(
            "audio.delete",
            &[("audio_id", audio_id), ("owner_id", owner_id)],
        )
        .await?;
        Ok(())
    }

    /// Resolve stream URL for a VK track.
    /// If direct MP3, returns URL. If HLS, stitches segments using SoundCloud resolver.
    pub async fn resolve_stream(
        &self,
        stream_ref: &Value,
        sc_resolver: &crate::providers::soundcloud::SoundCloud,
    ) -> Result<String, String> {
        let mut url = stream_ref["url"].as_str().unwrap_or("").to_string();
        let track_id = stream_ref["track_id"].as_str().unwrap_or("");

        // If URL is missing, refresh via audio.getById
        if url.is_empty() && !track_id.is_empty() {
            if let Ok(res) = self.call_vk("audio.getById", &[("audios", track_id)]).await {
                if let Some(item) = res["response"].as_array().and_then(|arr| arr.first()) {
                    if let Some(fresh_url) = item["url"].as_str() {
                        url = fresh_url.to_string();
                    }
                }
            }
        }

        if url.is_empty() {
            return Err("VK track stream URL is empty or blocked by copyright".into());
        }

        if url.contains(".m3u8") {
            sc_resolver.resolve_hls(&url, track_id).await
        } else {
            Ok(url)
        }
    }
}

pub fn parse_vk_items(items_val: &Value) -> Result<Vec<Track>, String> {
    let empty = Vec::new();
    let items = items_val.as_array().unwrap_or(&empty);
    let mut tracks = Vec::new();

    for it in items {
        let id = it["id"].to_string();
        let owner_id = it["owner_id"].to_string();
        let track_id = format!("{owner_id}_{id}");

        let title = it["title"].as_str().unwrap_or("").to_string();
        let artist = it["artist"].as_str().unwrap_or("").to_string();
        let duration_ms = it["duration"].as_u64().unwrap_or(0) * 1000;
        let album = it["album"]["title"].as_str().map(String::from);

        let cover = it["album"]["thumb"]["photo_600"]
            .as_str()
            .or_else(|| it["album"]["thumb"]["photo_300"].as_str())
            .map(String::from);

        let url = it["url"].as_str().unwrap_or("").to_string();
        let is_hls = url.contains(".m3u8");

        tracks.push(Track {
            id: track_id.clone(),
            provider: "vk".into(),
            title,
            artist: artist.clone(),
            album,
            duration_ms,
            cover,
            stream_ref: json!({
                "url": url,
                "isHls": is_hls,
                "track_id": track_id,
                "audio_id": id,
                "owner_id": owner_id,
            }),
            liked: false,
            permalink: None,
            artist_id: None,
            artists: vec![ArtistRef { id: None, name: artist }],
            release_date: None,
        });
    }

    Ok(tracks)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_vk_items() {
        let sample = json!([
            {
                "id": 12345,
                "owner_id": 67890,
                "title": "Around the World",
                "artist": "Daft Punk",
                "duration": 240,
                "url": "https://example.com/audio.mp3"
            }
        ]);
        let tracks = parse_vk_items(&sample).unwrap();
        assert_eq!(tracks.len(), 1);
        assert_eq!(tracks[0].id, "67890_12345");
        assert_eq!(tracks[0].provider, "vk");
        assert_eq!(tracks[0].title, "Around the World");
        assert_eq!(tracks[0].artist, "Daft Punk");
        assert_eq!(tracks[0].duration_ms, 240000);
    }
}
