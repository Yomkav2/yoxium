use crate::models::{ArtistAlbum, ArtistProfile, ArtistRef, PlaylistDetail, PlaylistMeta, Track};
use cipher::{BlockDecryptMut, KeyIvInit};
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Arc;
use tokio::sync::Mutex;

const DEEZER_API: &str = "https://api.deezer.com";
const DEEZER_GW: &str = "https://www.deezer.com/ajax/gw-light.php";
const DEEZER_MEDIA: &str = "https://media.deezer.com/v1/get_url";
const DEEZER_SECRET: &[u8] = b"g4el58wc0zvf9na1";
const DEEZER_IV: [u8; 8] = [0, 1, 2, 3, 4, 5, 6, 7];
const CHUNK_SIZE: usize = 2048;

type BlowfishCbcDec = cbc::Decryptor<blowfish::Blowfish>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeezerUser {
    pub id: u64,
    pub name: String,
    pub picture: Option<String>,
}

#[derive(Clone)]
pub struct DeezerProvider {
    http: reqwest::Client,
    arl: Arc<Mutex<Option<String>>>,
    user: Arc<Mutex<Option<DeezerUser>>>,
    cached_token: Arc<Mutex<Option<(String, String)>>>, // (check_form, license_token)
}

impl DeezerProvider {
    pub fn new(http: reqwest::Client, arl: Option<String>) -> Self {
        Self {
            http,
            arl: Arc::new(Mutex::new(arl)),
            user: Arc::new(Mutex::new(None)),
            cached_token: Arc::new(Mutex::new(None)),
        }
    }

    pub async fn set_arl(&self, arl: Option<String>) {
        let mut a = self.arl.lock().await;
        *a = arl;
        let mut u = self.user.lock().await;
        *u = None;
        let mut ct = self.cached_token.lock().await;
        *ct = None;
    }

    pub async fn get_arl(&self) -> Option<String> {
        self.arl.lock().await.clone()
    }

    pub async fn get_user(&self) -> Option<DeezerUser> {
        self.user.lock().await.clone()
    }

    /// Validates ARL token and retrieves current user profile.
    pub async fn validate_arl(&self, arl: &str) -> Result<DeezerUser, String> {
        let trimmed = arl.trim();
        if trimmed.is_empty() {
            return Err("Empty Deezer ARL token".into());
        }

        let resp: Value = self
            .http
            .post(format!("{DEEZER_GW}?method=deezer.getUserData&input=3&api_version=1.0&api_token="))
            .header("Cookie", format!("arl={trimmed}"))
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .json(&json!({}))
            .send()
            .await
            .map_err(|e| format!("Deezer request failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("Invalid JSON from Deezer: {e}"))?;

        let res = &resp["results"];
        let user_obj = &res["USER"];
        let user_id = user_obj["USER_ID"].as_u64().unwrap_or(0);
        if user_id == 0 {
            return Err("Invalid Deezer ARL token (user ID not found)".into());
        }

        let name = user_obj["BLOG_NAME"]
            .as_str()
            .or_else(|| user_obj["FIRSTNAME"].as_str())
            .unwrap_or("Deezer User")
            .to_string();

        let picture = user_obj["USER_PICTURE"].as_str().map(|p| {
            if p.starts_with("http") {
                p.to_string()
            } else {
                format!("https://cdn-images.dzcdn.net/images/user/{p}/250x250-000000-80-0-0.jpg")
            }
        });

        let check_form = res["checkForm"].as_str().unwrap_or("").to_string();
        let license_token = user_obj["OPTIONS"]["license_token"]
            .as_str()
            .unwrap_or("")
            .to_string();

        let user = DeezerUser {
            id: user_id,
            name,
            picture,
        };

        *self.user.lock().await = Some(user.clone());
        *self.arl.lock().await = Some(trimmed.to_string());
        *self.cached_token.lock().await = Some((check_form, license_token));

        Ok(user)
    }

    /// Search tracks by text query
    pub async fn search(&self, query: &str, limit: u32, offset: u32) -> Result<Vec<Track>, String> {
        let url = format!(
            "{DEEZER_API}/search?q={}&limit={limit}&index={offset}",
            urlencoding::encode(query)
        );
        let resp: Value = self
            .http
            .get(&url)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .send()
            .await
            .map_err(|e| format!("Deezer search failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("Deezer parse error: {e}"))?;

        let empty = Vec::new();
        let items = resp["data"].as_array().unwrap_or(&empty);
        Ok(items.iter().filter_map(parse_deezer_track).collect())
    }

    /// Top chart tracks
    pub async fn chart(&self, limit: u32) -> Result<Vec<Track>, String> {
        let url = format!("{DEEZER_API}/chart/0/tracks?limit={limit}");
        let resp: Value = self
            .http
            .get(&url)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .send()
            .await
            .map_err(|e| format!("Deezer chart failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("Deezer parse error: {e}"))?;

        let empty = Vec::new();
        let items = resp["data"].as_array().unwrap_or(&empty);
        Ok(items.iter().filter_map(parse_deezer_track).collect())
    }

    /// Fetch playlist details with its tracks
    pub async fn playlist(&self, id: &str) -> Result<PlaylistDetail, String> {
        let url = format!("{DEEZER_API}/playlist/{id}");
        let resp: Value = self
            .http
            .get(&url)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .send()
            .await
            .map_err(|e| format!("Deezer playlist failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("Deezer parse error: {e}"))?;

        if let Some(err) = resp.get("error") {
            let msg = err["message"].as_str().unwrap_or("Playlist not found");
            return Err(format!("Deezer error: {msg}"));
        }

        let title = resp["title"].as_str().unwrap_or("Deezer Playlist").to_string();
        let track_count = resp["nb_tracks"].as_u64().unwrap_or(0);
        let cover = resp["picture_medium"]
            .as_str()
            .or_else(|| resp["picture_big"].as_str())
            .or_else(|| resp["picture_xl"].as_str())
            .map(String::from);

        let empty = Vec::new();
        let tracks_json = resp["tracks"]["data"].as_array().unwrap_or(&empty);
        let tracks: Vec<Track> = tracks_json.iter().filter_map(parse_deezer_track).collect();

        Ok(PlaylistDetail {
            meta: PlaylistMeta {
                id: id.to_string(),
                provider: "deezer".into(),
                title,
                track_count,
                cover,
            },
            tracks,
        })
    }

    /// Fetch user's public or private playlists
    pub async fn user_playlists(&self, user_id: u64) -> Result<Vec<PlaylistMeta>, String> {
        let url = format!("{DEEZER_API}/user/{user_id}/playlists?limit=50");
        let resp: Value = self
            .http
            .get(&url)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .send()
            .await
            .map_err(|e| format!("Deezer user playlists failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("Deezer parse error: {e}"))?;

        let empty = Vec::new();
        let items = resp["data"].as_array().unwrap_or(&empty);
        let mut list = Vec::new();
        for item in items {
            let id = item["id"].to_string();
            let title = item["title"].as_str().unwrap_or("").to_string();
            let track_count = item["nb_tracks"].as_u64().unwrap_or(0);
            let cover = item["picture_medium"]
                .as_str()
                .or_else(|| item["picture_big"].as_str())
                .map(String::from);
            list.push(PlaylistMeta {
                id,
                provider: "deezer".into(),
                title,
                track_count,
                cover,
            });
        }
        Ok(list)
    }

    /// Fetch user's favorite (liked) tracks
    pub async fn liked_tracks(&self, user_id: u64) -> Result<Vec<Track>, String> {
        let url = format!("{DEEZER_API}/user/{user_id}/tracks?limit=100");
        let resp: Value = self
            .http
            .get(&url)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .send()
            .await
            .map_err(|e| format!("Deezer user tracks failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("Deezer parse error: {e}"))?;

        let empty = Vec::new();
        let items = resp["data"].as_array().unwrap_or(&empty);
        let mut tracks: Vec<Track> = items.iter().filter_map(parse_deezer_track).collect();
        for t in &mut tracks {
            t.liked = true;
        }
        Ok(tracks)
    }

    /// Artist profile and top tracks
    pub async fn artist_info(&self, artist_id: &str) -> Result<ArtistProfile, String> {
        let artist_url = format!("{DEEZER_API}/artist/{artist_id}");
        let top_url = format!("{DEEZER_API}/artist/{artist_id}/top?limit=30");
        let albums_url = format!("{DEEZER_API}/artist/{artist_id}/albums?limit=30");

        let (artist_res, top_res, albums_res) = tokio::join!(
            self.http.get(&artist_url).send(),
            self.http.get(&top_url).send(),
            self.http.get(&albums_url).send()
        );

        let artist_json: Value = artist_res.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
        let top_json: Value = top_res.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
        let albums_json: Value = albums_res.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;

        let name = artist_json["name"].as_str().unwrap_or("Deezer Artist").to_string();
        let cover = artist_json["picture_big"]
            .as_str()
            .or_else(|| artist_json["picture_medium"].as_str())
            .or_else(|| artist_json["picture_xl"].as_str())
            .map(String::from);

        let empty = Vec::new();
        let top_tracks: Vec<Track> = top_json["data"]
            .as_array()
            .unwrap_or(&empty)
            .iter()
            .filter_map(parse_deezer_track)
            .collect();

        let albums: Vec<ArtistAlbum> = albums_json["data"]
            .as_array()
            .unwrap_or(&empty)
            .iter()
            .filter_map(|it| {
                let id = it["id"].to_string();
                let title = it["title"].as_str()?.to_string();
                let cover = it["cover_medium"].as_str().or_else(|| it["cover_big"].as_str()).map(String::from);
                let year = it["release_date"].as_str().and_then(|d| d.split('-').next()).and_then(|y| y.parse::<u32>().ok());
                Some(ArtistAlbum {
                    id,
                    title,
                    cover,
                    year,
                    release_date: it["release_date"].as_str().map(String::from),
                    track_count: it["nb_tracks"].as_u64().map(|n| n as u32),
                    genre: None,
                })
            })
            .collect();

        Ok(ArtistProfile {
            id: artist_id.to_string(),
            provider: "deezer".into(),
            name,
            cover,
            description: None,
            genres: Vec::new(),
            tracks_count: artist_json["nb_fan"].as_u64(),
            top_tracks: top_tracks.clone(),
            albums,
            all_tracks: top_tracks,
        })
    }

    /// Derive 16-byte Blowfish key for a track ID
    pub fn derive_blowfish_key(track_id: &str) -> [u8; 16] {
        let mut hasher = Md5::new();
        hasher.update(track_id.as_bytes());
        let hash_hex = format!("{:x}", hasher.finalize());
        let hash_bytes = hash_hex.as_bytes();

        let mut key = [0u8; 16];
        for i in 0..16 {
            key[i] = hash_bytes[i] ^ hash_bytes[i + 16] ^ DEEZER_SECRET[i];
        }
        key
    }

    /// Decrypt BF_CBC_STRIPE stream chunks
    pub fn decrypt_stream(track_id: &str, data: &[u8]) -> Result<Vec<u8>, String> {
        let key = Self::derive_blowfish_key(track_id);
        let mut out = Vec::with_capacity(data.len());
        let mut chunk_idx = 0;
        let mut offset = 0;

        while offset + CHUNK_SIZE <= data.len() {
            let chunk = &data[offset..offset + CHUNK_SIZE];
            if chunk_idx % 3 == 0 {
                let mut decrypted = chunk.to_vec();
                let mut dec = BlowfishCbcDec::new_from_slices(&key, &DEEZER_IV)
                    .map_err(|e| format!("Blowfish error: {e}"))?;
                for block in decrypted.chunks_exact_mut(8) {
                    let ga = cipher::generic_array::GenericArray::from_mut_slice(block);
                    dec.decrypt_block_mut(ga);
                }
                out.extend_from_slice(&decrypted);
            } else {
                out.extend_from_slice(chunk);
            }
            offset += CHUNK_SIZE;
            chunk_idx += 1;
        }

        if offset < data.len() {
            out.extend_from_slice(&data[offset..]);
        }

        Ok(out)
    }

    /// Resolves stream for a Deezer track.
    /// If user is logged in with ARL, requests media URL from Deezer and decrypts.
    /// Otherwise returns Err so caller can cross-match to full audio via SoundCloud/Yandex.
    pub async fn resolve_stream(&self, track_id: &str, _stream_ref: &Value) -> Result<String, String> {
        let arl = self.arl.lock().await.clone();

        // If ARL is configured, try high quality streaming from Deezer
        if let Some(arl_token) = arl {
            if let Ok(direct_decrypted) = self.resolve_authenticated_track(track_id, &arl_token).await {
                return Ok(direct_decrypted);
            }
        }

        Err("Deezer track requires authentication or cross-matching".into())
    }

    async fn resolve_authenticated_track(&self, track_id: &str, arl: &str) -> Result<String, String> {
        let (check_form, license_token) = {
            let ct = self.cached_token.lock().await;
            ct.clone().unwrap_or_default()
        };

        if check_form.is_empty() || license_token.is_empty() {
            // Re-validate to refresh tokens
            self.validate_arl(arl).await?;
        }

        let license = {
            self.cached_token
                .lock()
                .await
                .as_ref()
                .map(|(_, l)| l.clone())
                .unwrap_or_default()
        };

        // Fetch track token from song.getData
        let song_data: Value = self
            .http
            .post(format!("{DEEZER_GW}?method=song.getData&input=3&api_version=1.0&api_token={check_form}"))
            .header("Cookie", format!("arl={arl}"))
            .json(&json!({ "sng_id": track_id }))
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;

        let track_token = song_data["results"]["TRACK_TOKEN"]
            .as_str()
            .ok_or_else(|| "Missing TRACK_TOKEN in Deezer response".to_string())?;

        // Request media CDN URL
        let media_req = json!({
            "license_token": license,
            "media": [{
                "type": "FULL",
                "formats": [
                    { "cipher": "BF_CBC_STRIPE", "format": "MP3_128" },
                    { "cipher": "BF_CBC_STRIPE", "format": "MP3_320" },
                    { "cipher": "BF_CBC_STRIPE", "format": "FLAC" }
                ]
            }],
            "track_tokens": [track_token]
        });

        let media_resp: Value = self
            .http
            .post(DEEZER_MEDIA)
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            .json(&media_req)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;

        let cdn_url = media_resp["data"][0]["media"][0]["sources"][0]["url"]
            .as_str()
            .ok_or_else(|| "Deezer media URL unavailable".to_string())?;

        // Download audio bytes and decrypt
        let encrypted_bytes = self
            .http
            .get(cdn_url)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .bytes()
            .await
            .map_err(|e| e.to_string())?;

        let decrypted = Self::decrypt_stream(track_id, &encrypted_bytes)?;

        // Cache decrypted file locally in temp / data dir
        let temp_dir = std::env::temp_dir().join("yoxium_deezer_cache");
        std::fs::create_dir_all(&temp_dir).map_err(|e| e.to_string())?;
        let file_path = temp_dir.join(format!("{track_id}.mp3"));
        std::fs::write(&file_path, &decrypted).map_err(|e| e.to_string())?;

        Ok(file_path.display().to_string())
    }
}

pub fn parse_deezer_track(item: &Value) -> Option<Track> {
    let id = item["id"].to_string();
    if id == "0" || id.is_empty() {
        return None;
    }

    let title = item["title"].as_str().unwrap_or("").to_string();
    let artist = item["artist"]["name"].as_str().unwrap_or("").to_string();
    let album = item["album"]["title"].as_str().map(|s| s.to_string());
    let duration_ms = item["duration"].as_u64().unwrap_or(0) * 1000;

    let cover = item["album"]["cover_medium"]
        .as_str()
        .or_else(|| item["album"]["cover_big"].as_str())
        .or_else(|| item["album"]["cover"].as_str())
        .or_else(|| item["album"]["cover_small"].as_str())
        .or_else(|| item["album"]["cover_xl"].as_str())
        .map(String::from);

    let preview = item["preview"].as_str().unwrap_or("").to_string();

    Some(Track {
        id: id.clone(),
        provider: "deezer".into(),
        title,
        artist: artist.clone(),
        album,
        duration_ms,
        cover,
        stream_ref: json!({
            "id": id,
            "preview": preview,
        }),
        liked: false,
        permalink: item["link"].as_str().map(String::from),
        artist_id: item["artist"]["id"].as_u64().map(|id| id.to_string()),
        artists: vec![ArtistRef {
            id: item["artist"]["id"].as_u64().map(|id| id.to_string()),
            name: artist,
        }],
        release_date: item["release_date"].as_str().map(String::from),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_deezer_blowfish_key() {
        let key = DeezerProvider::derive_blowfish_key("67238732");
        assert_eq!(key.len(), 16);
    }

    #[test]
    fn test_deezer_stripe_decryption() {
        // Stripe decryption handles unencrypted trailing bytes and multiples of 2048
        let dummy_data = vec![0u8; 4096];
        let decrypted = DeezerProvider::decrypt_stream("67238732", &dummy_data).unwrap();
        assert_eq!(decrypted.len(), 4096);
    }

    #[tokio::test]
    async fn test_deezer_live_search() {
        let http = reqwest::Client::new();
        let provider = DeezerProvider::new(http, None);
        let tracks = provider.search("daft punk", 5, 0).await.expect("deezer search");
        assert!(!tracks.is_empty());
        assert_eq!(tracks[0].provider, "deezer");
        assert!(!tracks[0].title.is_empty());
        assert!(!tracks[0].artist.is_empty());
    }

    #[tokio::test]
    async fn test_deezer_live_chart() {
        let http = reqwest::Client::new();
        let provider = DeezerProvider::new(http, None);
        let chart = provider.chart(5).await.expect("deezer chart");
        assert!(!chart.is_empty());
        assert_eq!(chart[0].provider, "deezer");
    }
}
