use base64::Engine;
use crate::models::{PlaylistDetail, PlaylistMeta, RotorBatch, Track, YandexStatus};
use hmac::{Hmac, Mac};
use md5::{Digest, Md5};
use regex::Regex;
use serde_json::{json, Value};
use sha2::Sha256;

const API: &str = "https://api.music.yandex.net";
/// Public salt used by official clients to sign storage download links.
const SIGN_SALT: &str = "XGRlBW9FXlekgbPrRHuSiA";
/// The Android app's public HMAC key: signs lyrics requests. Requires the
/// Android client headers on the request itself.
const ANDROID_SIGN_KEY: &str = "p93jhgh689SBReK6ghtw62";
const ANDROID_CLIENT_HEADERS: [(&str, &str); 2] = [
    ("X-Yandex-Music-Client", "YandexMusicAndroid/24023611"),
    ("User-Agent", "YandexMusicAndroid"),
];

/// Thin client for the private Yandex Music web API. Auth is a user-provided
/// OAuth token (pasted in Settings). Only the endpoints the app needs are
/// implemented; the download-link flow is deliberately defensive because
/// Yandex rotates the storage URL scheme now and then.
#[derive(Clone)]
pub struct Yandex {
    http: reqwest::Client,
    token: String,
}

impl Yandex {
    pub fn new(http: reqwest::Client, token: String) -> Self {
        Self { http, token }
    }

    async fn get_json(&self, path: &str) -> Result<Value, String> {
        let resp = self
            .http
            .get(format!("{API}{path}"))
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .send()
            .await
            .map_err(|e| format!("yandex request failed: {e}"))?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err("yandex_unauthorized".into());
        }
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("yandex api status {status}: {}", truncate(&body, 200)));
        }
        resp.json().await.map_err(|e| e.to_string())
    }

    pub async fn stations(&self, language: &str) -> Result<Vec<crate::models::WaveStation>, String> {
        let language = if language == "ru" { "ru" } else { "en" };
        let primary = self.get_json(&format!("/rotor/stations/list?language={language}")).await;
        if let Ok(value) = &primary {
            let stations = crate::station_catalog::legacy(value);
            if !stations.is_empty() { return Ok(stations); }
        }
        let dashboard_path = format!("/rotor/stations/dashboard?language={language}");
        let (genres, dashboard) = tokio::join!(
            self.get_json("/genres"),
            self.get_json(&dashboard_path)
        );
        let stations = crate::station_catalog::modern(&genres.unwrap_or(Value::Null), &dashboard.unwrap_or(Value::Null), language);
        if stations.is_empty() { Err(primary.err().unwrap_or_else(|| "yandex_stations_unavailable".into())) }
        else { Ok(stations) }
    }

    pub async fn account(&self) -> Result<YandexStatus, String> {
        let v = self.get_json("/account/status").await?;
        let r = &v["result"];
        let uid = r["account"]["uid"]
            .as_u64()
            .or_else(|| r["uid"].as_u64())
            .ok_or("yandex: no uid in account status")?;
        let login = r["account"]["login"]
            .as_str()
            .or_else(|| r["login"].as_str())
            .unwrap_or("user");
        let full_name = r["account"]["fullName"]
            .as_str()
            .or_else(|| r["fullName"].as_str())
            .map(String::from);
        Ok(YandexStatus {
            login: login.into(),
            uid,
            full_name,
        })
    }

    pub async fn search(&self, query: &str, limit: u32, page: u32) -> Result<Vec<Track>, String> {
        // `page` is mandatory as of the 2025 API — without it /search 400s.
        let v = self
            .get_json(&format!(
                "/search?type=track&text={}&limit={}&page={}",
                urlencode(query),
                limit,
                page
            ))
            .await?;
        let tracks = &v["result"]["tracks"];
        // Field was renamed `items` → `results` across API revisions.
        let arr = tracks["results"]
            .as_array()
            .or_else(|| tracks["items"].as_array());
        Ok(arr
            .map(|a| a.iter().filter_map(parse_track).collect())
            .unwrap_or_default())
    }

    pub async fn liked_track_ids(&self, uid: u64) -> Result<Vec<String>, String> {
        let v = self
            .get_json(&format!("/users/{uid}/likes/tracks"))
            .await?;
        Ok(v["result"]["library"]["tracks"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|t| id_string(&t["id"]))
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default())
    }

    /// Fetches full track objects for a list of ids in chunked batch calls.
    pub async fn tracks_by_ids(&self, ids: &[String]) -> Result<Vec<Track>, String> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let chunks: Vec<Vec<String>> = ids.chunks(50).map(|c| c.to_vec()).collect();
        let mut all_tracks = Vec::new();

        // Process in concurrent batches of 6 to drastically reduce network latency
        for batch in chunks.chunks(6) {
            let futures = batch.iter().map(|chunk| async {
                let v = self
                    .get_json(&format!("/tracks?track-ids={}", chunk.join(",")))
                    .await;
                match v {
                    Ok(val) => {
                        let parsed: Vec<Track> = val["result"]
                            .as_array()
                            .map(|arr| arr.iter().filter_map(parse_track).collect())
                            .unwrap_or_default();
                        parsed
                    }
                    Err(_) => Vec::new(),
                }
            });
            let batch_results = futures::future::join_all(futures).await;
            for tracks in batch_results {
                all_tracks.extend(tracks);
            }
        }

        Ok(all_tracks)
    }

    pub async fn playlists(&self, uid: u64) -> Result<Vec<PlaylistMeta>, String> {
        let v = self
            .get_json(&format!("/users/{uid}/playlists/list"))
            .await?;
        Ok(v["result"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|p| {
                        let count = p["trackCount"]
                            .as_u64()
                            .or_else(|| p["tracksCount"].as_u64())
                            .unwrap_or(0);
                        Some(PlaylistMeta {
                            id: id_string(&p["kind"])?,
                            provider: "yandex".into(),
                            title: p["title"].as_str()?.to_string(),
                            track_count: count,
                            cover: cover_url(&p["ogImage"], 300),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default())
    }

    pub async fn playlist(&self, uid: u64, kind: &str) -> Result<PlaylistDetail, String> {
        let v = self
            .get_json(&format!("/users/{uid}/playlists/{kind}"))
            .await?;
        let p = &v["result"];
        let meta = PlaylistMeta {
            id: kind.to_string(),
            provider: "yandex".into(),
            title: p["title"].as_str().unwrap_or("Playlist").to_string(),
            track_count: p["trackCount"].as_u64().unwrap_or(0),
            cover: cover_url(&p["ogImage"], 400),
        };
        let ids: Vec<String> = p["tracks"]
            .as_array()
            .map(|a| a.iter().filter_map(|t| id_string(&t["id"])).collect())
            .unwrap_or_default();
        let tracks = self.tracks_by_ids(&ids).await?;
        Ok(PlaylistDetail { meta, tracks })
    }

    /// Returns synced LRC lyrics for a track, if the account can access them.
    /// The endpoint requires an HMAC-SHA256 sign (Android app's public key)
    /// and the Android client headers; without Plus the content is a stub,
    /// which we detect and discard.
    pub async fn lyrics(&self, track_id: &str) -> Result<Option<String>, String> {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let mut mac = Hmac::<Sha256>::new_from_slice(ANDROID_SIGN_KEY.as_bytes())
            .map_err(|e| e.to_string())?;
        mac.update(format!("{track_id}{ts}").as_bytes());
        let sign = base64::engine::general_purpose::STANDARD.encode(mac.finalize().into_bytes());
        let path = format!(
            "/tracks/{track_id}/lyrics?format=LRC&timeStamp={ts}&sign={}",
            urlencode(&sign)
        );

        let resp = self
            .http
            .get(format!("{API}{path}"))
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .send()
            .await
            .map_err(|e| format!("yandex request failed: {e}"))?;
        if !resp.status().is_success() {
            return Ok(None);
        }
        let v: Value = resp.json().await.unwrap_or_default();
        let Some(download_url) = v["result"]["downloadUrl"].as_str().map(String::from) else {
            return Ok(None);
        };
        let lrc = match self.http.get(download_url).send().await {
            Ok(r) if r.status().is_success() => r.text().await.ok(),
            Ok(_) => None,
            Err(_) => None,
        };
        let Some(lrc) = lrc else { return Ok(None) };
        // Without Plus Yandex serves a placeholder instead of real lyrics.
        if !crate::lyrics_content::is_lyrics_text(&lrc) {
            return Ok(None);
        }
        Ok(Some(lrc))
    }

    /// Fetches plain lyrics from the track's supplement endpoint.
    /// This works for most Russian songs that don't have synchronized LRC lyrics,
    /// and does not require HMAC signatures or an active Plus subscription.
    pub async fn supplement_lyrics(&self, track_id: &str) -> Result<Option<String>, String> {
        let v = self.get_json(&format!("/tracks/{track_id}/supplement")).await?;
        let res = &v["result"];
        let text = res["lyrics"]["fullLyrics"]
            .as_str()
            .or_else(|| res["lyrics"]["lyrics"].as_str())
            .map(String::from);
        Ok(text)
    }

    /// Builds a direct storage URL for the track audio.
    ///
    /// Flow: `/tracks/{id}/download-info` → pick best variant → fetch its
    /// `downloadInfoUrl` (XML) → assemble `https://{host}/get-{codec}/{s}/{path}`.
    /// Candidate URL shapes are probed with a 1-byte range request because the
    /// exact form has changed across API revisions.
    pub async fn resolve_download(&self, track_id: &str) -> Result<String, String> {
        let v = self
            .get_json(&format!("/tracks/{track_id}/download-info"))
            .await?;
        let infos = v["result"]
            .as_array()
            .ok_or("yandex: no download info")?;

        // Prefer plain mp3 at the highest bitrate, fall back to anything.
        let mut best: Option<&Value> = None;
        for info in infos {
            let codec = info["codec"].as_str().unwrap_or("");
            let bitrate = info["bitrateInKbps"]
                .as_u64()
                .or_else(|| info["bitrate"].as_u64())
                .unwrap_or(0);
            let better = match best {
                None => true,
                Some(b) => {
                    let b_codec = b["codec"].as_str().unwrap_or("");
                    let b_bitrate = b["bitrateInKbps"]
                        .as_u64()
                        .or_else(|| b["bitrate"].as_u64())
                        .unwrap_or(0);
                    (codec == "mp3") > (b_codec == "mp3")
                        || (codec == b_codec && bitrate > b_bitrate)
                }
            };
            if better {
                best = Some(info);
            }
        }
        let info = best.ok_or("yandex: no downloadable variant")?;
        let diu = info["downloadInfoUrl"]
            .as_str()
            .ok_or("yandex: no downloadInfoUrl")?;

        let raw = self
            .http
            .get(diu)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .text()
            .await
            .map_err(|e| e.to_string())?;

        let field = |name: &str| -> Option<String> {
            let re = Regex::new(&format!("<{name}>([^<]+)</{name}>")).unwrap();
            re.captures(&raw).map(|c| c[1].to_string()).or_else(|| {
                // downloadInfoUrl may also answer with JSON
                serde_json::from_str::<Value>(&raw)
                    .ok()
                    .and_then(|v| v[name].as_str().map(String::from))
            })
        };
        let host = field("host").ok_or("yandex: no host in download info")?;
        let path = field("path").ok_or("yandex: no path in download info")?;
        let s = field("s");
        let ts = field("ts");
        let codec = info["codec"].as_str().unwrap_or("mp3").to_string();

        // Modern signed link: /get-mp3/{md5(SALT + path[1..] + s)}/{ts}{path}.
        // Older shapes are kept as fallback candidates.
        let mut candidates: Vec<String> = Vec::new();
        if let (Some(s), Some(ts)) = (&s, &ts) {
            let mut hasher = Md5::new();
            hasher.update(SIGN_SALT.as_bytes());
            hasher.update(path.trim_start_matches('/').as_bytes());
            hasher.update(s.as_bytes());
            let sign = format!("{:x}", hasher.finalize());
            candidates.push(format!("https://{host}/get-mp3/{sign}/{ts}{path}"));
        }
        if let Some(s) = &s {
            candidates.push(format!("https://{host}/get-{codec}/{s}/{path}"));
        }
        if let (Some(s), Some(ts)) = (&s, &ts) {
            candidates.push(format!(
                "https://{host}/get-{codec}/{s}/{path}?ts={ts}"
            ));
        }

        for url in candidates {
            if self.probe(&url).await {
                return Ok(url);
            }
        }
        Err("yandex: could not build a working download url".into())
    }

    async fn probe(&self, url: &str) -> bool {
        matches!(
            self.http
                .get(url)
                .header(reqwest::header::RANGE, "bytes=0-1")
                .send()
                .await,
            Ok(r) if r.status().is_success()
        )
    }

    /// Adds or removes a like on a track.
    /// Uses POST on /users/{uid}/likes/tracks/add-multiple or /remove
    /// with form-encoded track-ids={track_id}.
    pub async fn set_like(&self, uid: u64, track_id: &str, like: bool) -> Result<(), String> {
        let action = if like { "add-multiple" } else { "remove" };
        let url = format!("{API}/users/{uid}/likes/tracks/{action}");
        let resp = self
            .http
            .post(&url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(format!("track-ids={track_id}"))
            .send()
            .await
            .map_err(|e| format!("yandex request failed: {e}"))?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err("yandex_unauthorized".into());
        }
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("yandex like status {status}: {body}"));
        }
        Ok(())
    }

    /// Adds a global "don't like" for a track (Yandex thumbs-down).
    pub async fn set_dislike(&self, uid: u64, track_id: &str) -> Result<(), String> {
        let url = format!("{API}/users/{uid}/dislikes/tracks/add-multiple");
        let resp = self
            .http
            .post(&url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(format!("track-ids={track_id}"))
            .send()
            .await
            .map_err(|e| format!("yandex request failed: {e}"))?;
        let status = resp.status();
        if status.as_u16() == 401 {
            return Err("yandex_unauthorized".into());
        }
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("yandex dislike status {status}: {body}"));
        }
        Ok(())
    }

    /// Creates a new Rotor radio session ("Моя волна").
    pub async fn rotor_session_new(&self, seeds: &[String]) -> Result<RotorBatch, String> {
        let url = format!("{API}/rotor/session/new");
        let mut actual_seeds: Vec<String> = seeds.iter().map(|seed| if let Some(mood) = seed.strip_prefix("moodEnergy:") { format!("settingMoodEnergy:{mood}") } else { seed.clone() }).collect();
        if actual_seeds.iter().all(|seed| seed.starts_with("setting")) {
            actual_seeds.push("user:onyourwave".into());
        }
        let body = json!({ "seeds": actual_seeds });
        let resp = self
            .http
            .post(&url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("rotor new session failed: {e}"))?;

        let status = resp.status();
        if status.as_u16() == 401 {
            return Err("yandex_unauthorized".into());
        }
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("rotor new session error {status}: {body}"));
        }
        let v: Value = resp.json().await.map_err(|e| e.to_string())?;
        let res = &v["result"];
        let session_id = res["radioSessionId"]
            .as_str()
            .ok_or_else(|| "missing radioSessionId".to_string())?
            .to_string();
        let batch_id = res["batchId"].as_str().unwrap_or("").to_string();
        let sequence = res["sequence"].as_array();
        let tracks: Vec<Track> = sequence
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        let t = if item.get("track").is_some() {
                            &item["track"]
                        } else {
                            item
                        };
                        parse_track(t)
                    })
                    .collect()
            })
            .unwrap_or_default();
        Ok(RotorBatch {
            session_id,
            batch_id,
            tracks,
        })
    }

    /// Fetches next batch of tracks for an active Rotor session.
    pub async fn rotor_session_tracks(
        &self,
        session_id: &str,
        queue: &[String],
    ) -> Result<RotorBatch, String> {
        let url = format!("{API}/rotor/session/{session_id}/tracks");
        let body = json!({
            "queue": queue,
        });
        let resp = self
            .http
            .post(&url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("rotor tracks failed: {e}"))?;

        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("rotor tracks error {status}: {body}"));
        }
        let v: Value = resp.json().await.map_err(|e| e.to_string())?;
        let res = &v["result"];
        let batch_id = res["batchId"].as_str().unwrap_or("").to_string();
        let sequence = res["sequence"].as_array();
        let tracks: Vec<Track> = sequence
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        let t = if item.get("track").is_some() {
                            &item["track"]
                        } else {
                            item
                        };
                        parse_track(t)
                    })
                    .collect()
            })
            .unwrap_or_default();
        Ok(RotorBatch {
            session_id: session_id.to_string(),
            batch_id,
            tracks,
        })
    }

    /// Sends playback feedback to Rotor (radioStarted, trackStarted, trackFinished, skip).
    pub async fn rotor_feedback(
        &self,
        session_id: &str,
        batch_id: &str,
        event: Value,
    ) -> Result<(), String> {
        let url = format!("{API}/rotor/session/{session_id}/feedback");
        let body = json!({
            "event": event,
            "batchId": batch_id,
        });
        let _ = self
            .http
            .post(&url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .json(&body)
            .send()
            .await;
        Ok(())
    }

    /// Everything the Home page needs, tolerating partial failures.
    pub async fn home(&self) -> Result<crate::models::YandexHome, String> {
        let status = self.account().await?;
        let liked = self.liked_track_ids(status.uid).await.unwrap_or_default();
        let playlists = self.playlists(status.uid).await.unwrap_or_default();
        Ok(crate::models::YandexHome {
            status,
            liked_count: liked.len() as u64,
            playlists,
        })
    }

    /// Fetches an artist's brief info: details, popular tracks, and albums.
    pub async fn artist_info(&self, artist_id: &str) -> Result<crate::models::ArtistProfile, String> {
        let url = format!("{API}/artists/{artist_id}/brief-info");
        let resp = self
            .http
            .get(&url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .send()
            .await
            .map_err(|e| format!("yandex artist request failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("yandex artist request returned {}", resp.status()));
        }
        let body: Value = resp.json().await.map_err(|e| e.to_string())?;
        let res = &body["result"];
        let art = &res["artist"];
        let name = art["name"].as_str().unwrap_or("Unknown").to_string();
        let cover = cover_url(&art["cover"]["uri"], 400).or_else(|| cover_url(&art["ogImage"], 400));
        let description = art["description"]["text"].as_str().map(String::from);
        let genres = art["genres"]
            .as_array()
            .map(|arr| arr.iter().filter_map(|g| g.as_str().map(String::from)).collect())
            .unwrap_or_default();
        let tracks_count = art["counts"]["tracks"].as_u64();

        let top_tracks: Vec<Track> = res["popularTracks"]
            .as_array()
            .map(|arr| arr.iter().filter_map(parse_track).collect())
            .unwrap_or_default();

        let albums: Vec<crate::models::ArtistAlbum> = res["albums"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|alb| {
                        let id = id_string(&alb["id"])?;
                        let title = alb["title"].as_str().unwrap_or("Untitled").to_string();
                        let year = alb["year"].as_u64().map(|y| y as u32);
                        let release_date = alb["releaseDate"].as_str().map(String::from);
                        let cover = cover_url(&alb["coverUri"], 400);
                        let track_count = alb["trackCount"].as_u64().map(|c| c as u32);
                        let genre = alb["genre"].as_str().map(String::from);
                        Some(crate::models::ArtistAlbum {
                            id,
                            title,
                            year,
                            release_date,
                            cover,
                            track_count,
                            genre,
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        let all_tracks_url = format!("{API}/artists/{artist_id}/tracks?page=0&pageSize=50");
        let all_tracks_resp = self
            .http
            .get(&all_tracks_url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .send()
            .await;

        let all_tracks: Vec<Track> = match all_tracks_resp {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(body) = resp.json::<Value>().await {
                    let tracks_arr = body["result"]["tracks"]
                        .as_array()
                        .or_else(|| body["result"].as_array());
                    tracks_arr
                        .map(|arr| arr.iter().filter_map(parse_track).collect())
                        .unwrap_or_default()
                } else {
                    Vec::new()
                }
            }
            _ => Vec::new(),
        };

        Ok(crate::models::ArtistProfile {
            id: artist_id.to_string(),
            provider: "yandex".into(),
            name,
            cover,
            description,
            genres,
            tracks_count,
            top_tracks,
            albums,
            all_tracks,
        })
    }

    /// Fetches an album with all its tracks (for album playback in the playlist view).
    pub async fn album_with_tracks(&self, album_id: &str) -> Result<crate::models::PlaylistDetail, String> {
        let url = format!("{API}/albums/{album_id}/with-tracks");
        let resp = self
            .http
            .get(&url)
            .header("Authorization", format!("OAuth {}", self.token))
            .header(ANDROID_CLIENT_HEADERS[0].0, ANDROID_CLIENT_HEADERS[0].1)
            .header(ANDROID_CLIENT_HEADERS[1].0, ANDROID_CLIENT_HEADERS[1].1)
            .send()
            .await
            .map_err(|e| format!("yandex album request failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("yandex album request returned {}", resp.status()));
        }
        let body: Value = resp.json().await.map_err(|e| e.to_string())?;
        let res = &body["result"];
        let title = res["title"].as_str().unwrap_or("Untitled").to_string();
        let cover = cover_url(&res["coverUri"], 400).or_else(|| cover_url(&res["ogImage"], 400));
        let mut tracks = Vec::new();
        if let Some(vols) = res["volumes"].as_array() {
            for v in vols {
                if let Some(arr) = v.as_array() {
                    for t in arr {
                        if let Some(track) = parse_track(t) {
                            tracks.push(track);
                        }
                    }
                }
            }
        }
        let meta = crate::models::PlaylistMeta {
            id: format!("album:{album_id}"),
            provider: "yandex".into(),
            title,
            track_count: tracks.len() as u64,
            cover,
        };
        Ok(crate::models::PlaylistDetail { meta, tracks })
    }
}

fn id_string(v: &Value) -> Option<String> {
    v.as_str()
        .map(String::from)
        .or_else(|| v.as_u64().map(|n| n.to_string()))
}

fn cover_url(v: &Value, size: u32) -> Option<String> {
    v.as_str().map(|u| {
        let sized = format!("{size}x{size}");
        // Older responses use `%%s`, current ones plain `%%` as placeholder.
        let out = u.replace("%%s", &sized).replace("%%", &sized);
        // ogImage is scheme-less; <img> would treat it as a relative path.
        if out.starts_with("http") {
            out
        } else {
            format!("https://{out}")
        }
    })
}

fn parse_track(v: &Value) -> Option<Track> {
    let id = id_string(&v["id"])?;
    let title = crate::download::clean_title(v["title"].as_str()?);
    let artists: Vec<crate::models::ArtistRef> = v["artists"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| {
                    let name = x["name"].as_str()?.to_string();
                    let id = id_string(&x["id"]);
                    Some(crate::models::ArtistRef { id, name })
                })
                .collect()
        })
        .unwrap_or_default();

    let artist = if !artists.is_empty() {
        artists.iter().map(|a| a.name.as_str()).collect::<Vec<_>>().join(", ")
    } else {
        "Unknown artist".into()
    };
    let album = v["albums"][0]["title"].as_str().map(String::from);
    let release_date = v["albums"][0]["releaseDate"]
        .as_str()
        .map(String::from)
        .or_else(|| v["albums"][0]["year"].as_u64().map(|y| y.to_string()));
    let duration_ms = v["durationMs"].as_u64().unwrap_or(0);
    let cover = cover_url(&v["ogImage"], 400)
        .or_else(|| cover_url(&v["albums"][0]["coverUri"], 400));

    Some(Track {
        stream_ref: json!({ "trackId": id }),
        permalink: Some(format!("https://music.yandex.ru/track/{id}")),
        id,
        provider: "yandex".into(),
        title,
        artist,
        album,
        duration_ms,
        cover,
        liked: false,
        artist_id: artists.first().and_then(|a| a.id.clone()),
        artists,
        release_date,
    })
}

fn urlencode(s: &str) -> String {
    let mut out = String::new();
    for b in s.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn truncate(s: &str, n: usize) -> &str {
    match s.get(..n) {
        Some(prefix) => prefix,
        None => s,
    }
}
