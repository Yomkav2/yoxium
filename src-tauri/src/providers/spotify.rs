use crate::models::{ArtistRef, PlaylistDetail, PlaylistMeta, SpotifyUser, Track};
use base64::Engine;
use regex::Regex;
use serde_json::{json, Value};
use std::sync::Arc;
use tokio::sync::Mutex;

const USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

#[derive(Clone)]
pub struct SpotifyProvider {
    http: reqwest::Client,
    token: Arc<Mutex<Option<(String, u64)>>>,
    client_id: Arc<Mutex<Option<String>>>,
    client_secret: Arc<Mutex<Option<String>>>,
    user_token: Arc<Mutex<Option<String>>>,
    web_client_token: Arc<Mutex<Option<String>>>,
}

impl SpotifyProvider {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .expect("failed to build spotify reqwest client");
        Self {
            http,
            token: Arc::new(Mutex::new(None)),
            client_id: Arc::new(Mutex::new(None)),
            client_secret: Arc::new(Mutex::new(None)),
            user_token: Arc::new(Mutex::new(None)),
            web_client_token: Arc::new(Mutex::new(None)),
        }
    }

    pub fn clone_ref(&self) -> Self {
        self.clone()
    }

    pub async fn set_credentials(&self, client_id: Option<String>, client_secret: Option<String>) {
        *self.client_id.lock().await = client_id;
        *self.client_secret.lock().await = client_secret;
        *self.token.lock().await = None;
    }

    pub async fn set_user_token(&self, token: Option<String>) {
        *self.user_token.lock().await = token;
    }

    pub async fn set_web_client_token(&self, token: Option<String>) { *self.web_client_token.lock().await = token; }
    pub async fn web_client_token(&self) -> Option<String> { self.web_client_token.lock().await.clone() }

    pub async fn get_user_token(&self) -> Option<String> {
        self.user_token.lock().await.clone()
    }

    pub async fn me(&self) -> Result<SpotifyUser, String> {
        let tok = self.get_user_token().await.ok_or("Spotify not logged in")?;
        self.validate_user_token(&tok).await
    }

    pub async fn validate_user_token(&self, tok: &str) -> Result<SpotifyUser, String> {
        if let Ok(resp) = self
            .http
            .get("https://api.spotify.com/v1/me")
            .header("Authorization", format!("Bearer {tok}"))
            .header("Accept", "application/json")
            .header("Origin", "https://open.spotify.com")
            .header("Referer", "https://open.spotify.com/")
            .header("app-platform", "WebPlayer")
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(body) = resp.json::<Value>().await {
                    if let Some(user) = parse_api_user(&body) { return Ok(user); }
                }
            }
        }

        // Web Player tokens need its own API; their presence alone does not prove login.
        let body = self.pathfinder(&tok, "profileAttributes", "08ffb4730af3746e04a8301396f20875dbbce10c75243803091a9274eacc8ac0", json!({})).await?;
        parse_web_user(&body).ok_or_else(|| "spotify_reconnect_required".into())
    }

    async fn pathfinder(&self, token: &str, operation: &str, hash: &str, variables: Value) -> Result<Value, String> {
        let payload = json!({ "operationName": operation, "variables": variables,
            "extensions": { "persistedQuery": { "version": 1, "sha256Hash": hash } } });
        let mut error = "spotify_liked_unavailable";
        // v2 is used by the current Web Player; v1 remains a compatibility fallback.
        for version in ["v2", "v1"] {
            let mut request = self.http.post(format!("https://api-partner.spotify.com/pathfinder/{version}/query"))
                .bearer_auth(token).header("Origin", "https://open.spotify.com")
                .header("Referer", "https://open.spotify.com/").header("app-platform", "WebPlayer")
                .json(&payload);
            if let Some(client) = self.web_client_token().await { request = request.header("client-token", client); }
            let resp = request.send().await.map_err(|_| "spotify_liked_unavailable")?;
            if resp.status().as_u16() == 401 { error = "spotify_reconnect_required"; }
            if resp.status().is_success() {
                if let Ok(body) = resp.json::<Value>().await {
                    if body.get("errors").is_none_or(|errors| errors.as_array().is_some_and(|items| items.is_empty())) && body["data"].is_object() { return Ok(body); }
                }
            }
        }
        Err(error.into())
    }

    async fn liked_page(&self, limit: u32, offset: u32) -> Result<SavedPage, String> {
        let tok = self.get_user_token().await.ok_or("Spotify not logged in")?;
        let resp = self.http.get("https://api.spotify.com/v1/me/tracks")
            .query(&[("limit", limit.min(50)), ("offset", offset)]).bearer_auth(&tok).send().await;
        if let Ok(resp) = resp {
            if resp.status().is_success() {
                if let Ok(body) = resp.json::<Value>().await {
                    if let Some(page) = parse_saved_page(&body, false) { return Ok(page); }
                }
            }
        }
        let body = self.pathfinder(&tok, "fetchLibraryTracks", "087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240", json!({ "offset": offset, "limit": limit.min(50) })).await?;
        parse_saved_page(&body, true).ok_or_else(|| "spotify_liked_unavailable".into())
    }

    pub async fn liked_tracks(&self, limit: u32, offset: u32) -> Result<Vec<Track>, String> {
        Ok(self.liked_page(limit, offset).await?.tracks)
    }

    pub async fn liked_track_ids(&self) -> Result<Vec<String>, String> {
        let tracks = self.all_liked_tracks().await?;
        Ok(tracks.into_iter().map(|t| t.id).collect())
    }

    pub async fn all_liked_tracks(&self) -> Result<Vec<Track>, String> {
        collect_saved_pages(|offset| self.liked_page(50, offset)).await
    }

    pub async fn user_playlists(&self) -> Result<Vec<PlaylistMeta>, String> {
        let tok = self.get_user_token().await.ok_or("Spotify not logged in")?;

        // 1. Try official Spotify Web API:
        let url = "https://api.spotify.com/v1/me/playlists?limit=50";
        let req = self
            .http
            .get(url)
            .header("Authorization", format!("Bearer {tok}"))
            .header("Accept", "application/json")
            .header("Origin", "https://open.spotify.com")
            .header("Referer", "https://open.spotify.com/")
            .header("app-platform", "WebPlayer");

        if let Ok(resp) = req.send().await {
            if resp.status().is_success() {
                if let Ok(body) = resp.json::<Value>().await {
                    let mut playlists = Vec::new();
                    if let Some(items) = body["items"].as_array() {
                        for item in items {
                            let id = item["id"].as_str().unwrap_or("").to_string();
                            let title = item["name"].as_str().unwrap_or("Spotify Playlist").to_string();
                            let cover = item["images"]
                                .as_array()
                                .and_then(|a| a.first())
                                .and_then(|img| img["url"].as_str())
                                .map(String::from);
                            let track_count = item["tracks"]["total"].as_u64().unwrap_or(0);

                            if !id.is_empty() {
                                playlists.push(PlaylistMeta {
                                    id,
                                    provider: "spotify".into(),
                                    title,
                                    track_count,
                                    cover,
                                });
                            }
                        }
                    }
                    if !playlists.is_empty() {
                        return Ok(playlists);
                    }
                }
            }
        }

        // 2. Try Spotify Web Player native Pathfinder GraphQL (libraryV3) via POST:
        let post_body = json!({
            "operationName": "libraryV3",
            "variables": {
                "filters": null,
                "order": null,
                "textFilter": null,
                "features": null,
                "limit": 50,
                "offset": 0
            },
            "extensions": {
                "persistedQuery": {
                    "version": 1,
                    "sha256Hash": "390c78e5b951029bad359785e69b07b536a509c581cbcd0aded5e5067f187455"
                }
            }
        });
        if let Ok(resp_post) = self
            .http
            .post("https://api-partner.spotify.com/pathfinder/v1/query")
            .header("Authorization", format!("Bearer {tok}"))
            .header("Accept", "application/json")
            .header("Origin", "https://open.spotify.com")
            .header("Referer", "https://open.spotify.com/")
            .header("app-platform", "WebPlayer")
            .json(&post_body)
            .send()
            .await
        {
            if resp_post.status().is_success() {
                if let Ok(body) = resp_post.json::<Value>().await {
                    if let Some(items) = body["data"]["me"]["library"]["contents"]["items"].as_array() {
                        let mut playlists = Vec::new();
                        for item in items {
                            let data = if item["data"].is_object() {
                                &item["data"]
                            } else if item["item"]["data"].is_object() {
                                &item["item"]["data"]
                            } else {
                                item
                            };
                            let uri = data["uri"].as_str().unwrap_or("");
                            if uri.contains(":playlist:") || uri.contains("/playlist/") {
                                let id = uri.strip_prefix("spotify:playlist:").unwrap_or(uri).to_string();
                                let title = data["name"].as_str().unwrap_or("Spotify Playlist").to_string();
                                let cover = data["images"]["items"]
                                    .as_array()
                                    .or_else(|| data["images"].as_array())
                                    .and_then(|a| a.first())
                                    .and_then(|img| {
                                        img["sources"]
                                            .as_array()
                                            .and_then(|s| s.first())
                                            .and_then(|src| src["url"].as_str())
                                            .or_else(|| img["url"].as_str())
                                    })
                                    .map(String::from);
                                let track_count = data["tracks"]["totalCount"]
                                    .as_u64()
                                    .or_else(|| data["tracks"]["total"].as_u64())
                                    .or_else(|| data["totalCount"].as_u64())
                                    .unwrap_or(0);
                                if !id.is_empty() {
                                    playlists.push(PlaylistMeta {
                                        id,
                                        provider: "spotify".into(),
                                        title,
                                        track_count,
                                        cover,
                                    });
                                }
                            }
                        }
                        if !playlists.is_empty() {
                            return Ok(playlists);
                        }
                    }
                }
            }
        }

        // 3. Fallback: spclient rootlist
        let user_id = self.me().await.map(|u| u.id).unwrap_or_else(|_| "me".into());
        let sp_url = format!("https://spclient.wg.spotify.com/playlist/v2/user/{user_id}/rootlist?decorate=revision,attributes,length,owner,capabilities,status_code&from=0&length=50");
        if let Ok(resp_sp) = self
            .http
            .get(&sp_url)
            .header("Authorization", format!("Bearer {tok}"))
            .header("Accept", "application/json")
            .header("Origin", "https://open.spotify.com")
            .header("Referer", "https://open.spotify.com/")
            .header("app-platform", "WebPlayer")
            .send()
            .await
        {
            if resp_sp.status().is_success() {
                if let Ok(body) = resp_sp.json::<Value>().await {
                    if let Some(contents) = body["contents"]["items"].as_array() {
                        let mut playlists = Vec::new();
                        for item in contents {
                            let uri = item["uri"].as_str().unwrap_or("");
                            let id = uri.strip_prefix("spotify:playlist:").unwrap_or(uri).to_string();
                            let title = item["attributes"]["name"].as_str().unwrap_or("Spotify Playlist").to_string();
                            let track_count = item["length"].as_u64().unwrap_or(0);
                            if !id.is_empty() {
                                playlists.push(PlaylistMeta {
                                    id,
                                    provider: "spotify".into(),
                                    title,
                                    track_count,
                                    cover: None,
                                });
                            }
                        }
                        if !playlists.is_empty() {
                            return Ok(playlists);
                        }
                    }
                }
            }
        }

        Ok(Vec::new())
    }

    pub async fn set_like(&self, track_id: &str, like: bool) -> Result<(), String> {
        let tok = self.get_user_token().await.ok_or("Spotify not logged in")?;
        let clean_id = extract_spotify_id(track_id);
        let url = format!("https://api.spotify.com/v1/me/tracks?ids={clean_id}");
        let req = if like {
            self.http.put(&url)
        } else {
            self.http.delete(&url)
        };
        let _ = req
            .header("Authorization", format!("Bearer {tok}"))
            .header("Accept", "application/json")
            .header("Origin", "https://open.spotify.com")
            .header("Referer", "https://open.spotify.com/")
            .header("app-platform", "WebPlayer")
            .send()
            .await;
        Ok(())
    }

    async fn fallback_search(&self, query: &str, limit: u32, offset: u32) -> Result<Vec<Track>, String> {
        let url = reqwest::Url::parse_with_params(
            "https://itunes.apple.com/search",
            &[
                ("term", query),
                ("entity", "song"),
                ("limit", &limit.to_string()),
                ("offset", &offset.to_string()),
            ],
        )
        .map_err(|e| e.to_string())?;

        let resp = self.http.get(url).send().await.map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Ok(Vec::new());
        }

        let body: Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut tracks = Vec::new();
        if let Some(items) = body["results"].as_array() {
            for item in items {
                let track_id = item["trackId"].as_u64().map(|id| id.to_string()).unwrap_or_default();
                let title = item["trackName"].as_str().unwrap_or("Unknown").to_string();
                let artist = item["artistName"].as_str().unwrap_or("Unknown").to_string();
                let album = item["collectionName"].as_str().map(String::from);
                let duration_ms = item["trackTimeMillis"].as_u64().unwrap_or(0);
                let preview_url = item["previewUrl"].as_str().map(String::from);
                let cover = item["artworkUrl100"]
                    .as_str()
                    .map(|u| u.replace("100x100bb", "600x600bb"));

                tracks.push(Track {
                    id: format!("sp_{track_id}"),
                    provider: "spotify".into(),
                    title: title.clone(),
                    artist: artist.clone(),
                    album,
                    duration_ms,
                    cover,
                    stream_ref: json!({
                        "spotifyId": track_id,
                        "title": title,
                        "artist": artist,
                        "previewUrl": preview_url,
                    }),
                    liked: false,
                    permalink: item["trackViewUrl"].as_str().map(String::from),
                    artist_id: item["artistId"].as_u64().map(|id| id.to_string()),
                    artists: vec![ArtistRef { id: None, name: artist }],
                    release_date: item["releaseDate"].as_str().map(String::from),
                });
            }
        }
        Ok(tracks)
    }

    pub async fn test_connection(&self) -> bool {
        if let Ok(Some(tok)) = self.get_access_token().await {
            let test_url = "https://api.spotify.com/v1/search?q=test&type=track&limit=1";
            if let Ok(resp) = self
                .http
                .get(test_url)
                .header("Authorization", format!("Bearer {tok}"))
                .send()
                .await
            {
                return resp.status().is_success();
            }
        }
        false
    }

    async fn get_access_token(&self) -> Result<Option<String>, String> {
        let (cid, csecret) = {
            let id = self.client_id.lock().await.clone();
            let secret = self.client_secret.lock().await.clone();
            (id, secret)
        };

        if let (Some(id), Some(secret)) = (cid, csecret) {
            if !id.is_empty() && !secret.is_empty() {
                let mut token_lock = self.token.lock().await;
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs();

                if let Some((tok, exp)) = &*token_lock {
                    if now + 60 < *exp {
                        return Ok(Some(tok.clone()));
                    }
                }

                let req = self
                    .http
                    .post("https://accounts.spotify.com/api/token")
                    .header(
                        "Authorization",
                        format!("Basic {}", base64::engine::general_purpose::STANDARD.encode(format!("{id}:{secret}"))),
                    )
                    .form(&[("grant_type", "client_credentials")]);

                let resp = req
                    .send()
                    .await
                    .map_err(|e| e.to_string())?;

                if resp.status().is_success() {
                    let json: Value = resp.json().await.map_err(|e| e.to_string())?;
                    if let Some(tok) = json["access_token"].as_str() {
                        let expires_in = json["expires_in"].as_u64().unwrap_or(3600);
                        *token_lock = Some((tok.to_string(), now + expires_in));
                        return Ok(Some(tok.to_string()));
                    }
                } else {
                    let err_txt = resp.text().await.unwrap_or_default();
                    eprintln!("spotify token error: {err_txt}");
                }
            }
        }
        Ok(None)
    }

    /// Searches tracks via Spotify API if credentials exist, or via Spotify web query.
    pub async fn search(&self, query: &str, limit: u32, offset: u32) -> Result<Vec<Track>, String> {
        let clean_q = query.trim();

        // 1. If query is a Spotify link or ID (e.g. spotify:track:..., open.spotify.com/.../track/...)
        if clean_q.contains("/track/") || clean_q.contains(":track:") {
            let id = extract_spotify_id(clean_q);
            if let Ok(t) = self.track_embed(&id).await {
                return Ok(vec![t]);
            }
        } else if clean_q.contains("/playlist/") || clean_q.contains(":playlist:") {
            let id = extract_spotify_id(clean_q);
            if let Ok(pl) = self.playlist_embed(&id).await {
                return Ok(pl.tracks);
            }
        } else if clean_q.contains("/album/") || clean_q.contains(":album:") {
            let id = extract_spotify_id(clean_q);
            if let Ok(alb) = self.album_embed(&id).await {
                return Ok(alb.tracks);
            }
        } else if (clean_q.len() == 21 || clean_q.len() == 22)
            && clean_q.chars().all(|c| c.is_ascii_alphanumeric())
        {
            if let Ok(t) = self.track_embed(clean_q).await {
                return Ok(vec![t]);
            }
            if let Ok(pl) = self.playlist_embed(clean_q).await {
                return Ok(pl.tracks);
            }
            if let Ok(alb) = self.album_embed(clean_q).await {
                return Ok(alb.tracks);
            }
        }

        // 2. If user token exists, use it with official Spotify search:
        if let Some(user_tok) = self.get_user_token().await {
            let limit_str = limit.to_string();
            let offset_str = offset.to_string();
            if let Ok(url) = reqwest::Url::parse_with_params(
                "https://api.spotify.com/v1/search",
                &[
                    ("q", clean_q),
                    ("type", "track"),
                    ("limit", &limit_str),
                    ("offset", &offset_str),
                ],
            ) {
                if let Ok(resp) = self
                    .http
                    .get(url)
                    .header("Authorization", format!("Bearer {user_tok}"))
                    .send()
                    .await
                {
                    if resp.status().is_success() {
                        if let Ok(body) = resp.json::<Value>().await {
                            if let Some(items) = body["tracks"]["items"].as_array() {
                                let results: Vec<Track> = items.iter().filter_map(parse_api_track).collect();
                                if !results.is_empty() {
                                    return Ok(results);
                                }
                            }
                        }
                    }
                }
            }
        }

        // 3. If developer credentials exist, try them:
        if let Ok(Some(token)) = self.get_access_token().await {
            let limit_str = limit.to_string();
            let offset_str = offset.to_string();
            if let Ok(url) = reqwest::Url::parse_with_params(
                "https://api.spotify.com/v1/search",
                &[
                    ("q", clean_q),
                    ("type", "track"),
                    ("limit", &limit_str),
                    ("offset", &offset_str),
                ],
            ) {
                if let Ok(resp) = self
                    .http
                    .get(url)
                    .header("Authorization", format!("Bearer {token}"))
                    .send()
                    .await
                {
                    if resp.status().is_success() {
                        if let Ok(body) = resp.json::<Value>().await {
                            if let Some(items) = body["tracks"]["items"].as_array() {
                                let results: Vec<Track> = items.iter().filter_map(parse_api_track).collect();
                                if !results.is_empty() {
                                    return Ok(results);
                                }
                            }
                        }
                    }
                }
            }
        }

        // 4. Reliable fallback search (never empty!):
        self.fallback_search(clean_q, limit, offset).await
    }

    /// Fetches a Spotify track using the embed metadata endpoint.
    pub async fn track_embed(&self, track_id: &str) -> Result<Track, String> {
        let clean_id = extract_spotify_id(track_id);
        let url = format!("https://open.spotify.com/embed/track/{clean_id}");
        let html = self
            .http
            .get(&url)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .text()
            .await
            .map_err(|e| e.to_string())?;

        let data = extract_next_data(&html)?;
        let entity = &data["props"]["pageProps"]["state"]["data"]["entity"];
        if entity.is_null() {
            return Err("Spotify track entity not found".into());
        }

        let title = entity["title"].as_str().or_else(|| entity["name"].as_str()).unwrap_or("Unknown").to_string();
        let artists: Vec<ArtistRef> = entity["artists"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|a| {
                        let name = a["name"].as_str()?.to_string();
                        let id = a["uri"].as_str().map(|u| u.replace("spotify:artist:", ""));
                        Some(ArtistRef { id, name })
                    })
                    .collect()
            })
            .unwrap_or_default();

        let artist_str = if !artists.is_empty() {
            artists.iter().map(|a| a.name.as_str()).collect::<Vec<_>>().join(", ")
        } else {
            "Unknown artist".into()
        };

        let cover = extract_cover(entity);
        let duration_ms = entity["duration"].as_u64().unwrap_or(0);
        let release_date = entity["releaseDate"]["isoString"].as_str().map(String::from);
        let preview_url = entity["audioPreview"]["url"].as_str().map(String::from);

        Ok(Track {
            id: clean_id.clone(),
            provider: "spotify".into(),
            title: title.clone(),
            artist: artist_str.clone(),
            album: None,
            duration_ms,
            cover,
            stream_ref: json!({
                "spotifyId": clean_id,
                "title": title,
                "artist": artist_str,
                "previewUrl": preview_url,
            }),
            liked: false,
            permalink: Some(format!("https://open.spotify.com/track/{clean_id}")),
            artist_id: artists.first().and_then(|a| a.id.clone()),
            artists,
            release_date,
        })
    }

    /// Fetches a Spotify playlist using the embed metadata endpoint.
    pub async fn playlist_embed(&self, playlist_id: &str) -> Result<PlaylistDetail, String> {
        let clean_id = extract_spotify_id(playlist_id);
        let url = format!("https://open.spotify.com/embed/playlist/{clean_id}");
        let html = self
            .http
            .get(&url)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .text()
            .await
            .map_err(|e| e.to_string())?;

        let data = extract_next_data(&html)?;
        let entity = &data["props"]["pageProps"]["state"]["data"]["entity"];
        if entity.is_null() {
            return Err("Spotify playlist entity not found".into());
        }

        let title = entity["title"].as_str().or_else(|| entity["name"].as_str()).unwrap_or("Spotify Playlist").to_string();
        let cover = extract_cover(entity);

        let mut tracks = Vec::new();
        if let Some(track_list) = entity["trackList"].as_array() {
            for item in track_list {
                let tid = item["uri"]
                    .as_str()
                    .map(|u| u.replace("spotify:track:", ""))
                    .unwrap_or_else(|| format!("sp_{}", tracks.len()));
                let t_title = item["title"].as_str().unwrap_or("Untitled").to_string();
                let t_artist = item["subtitle"].as_str().unwrap_or("Unknown").to_string();
                let dur = item["duration"].as_u64().unwrap_or(0);
                let preview_url = item["audioPreview"]["url"].as_str().map(String::from);

                tracks.push(Track {
                    id: tid.clone(),
                    provider: "spotify".into(),
                    title: t_title.clone(),
                    artist: t_artist.clone(),
                    album: Some(title.clone()),
                    duration_ms: dur,
                    cover: cover.clone(),
                    stream_ref: json!({
                        "spotifyId": tid,
                        "title": t_title,
                        "artist": t_artist,
                        "previewUrl": preview_url,
                    }),
                    liked: false,
                    permalink: Some(format!("https://open.spotify.com/track/{tid}")),
                    artist_id: None,
                    artists: vec![ArtistRef { id: None, name: t_artist }],
                    release_date: None,
                });
            }
        }

        Ok(PlaylistDetail {
            meta: PlaylistMeta {
                id: clean_id,
                provider: "spotify".into(),
                title,
                track_count: tracks.len() as u64,
                cover,
            },
            tracks,
        })
    }

    /// Fetches a Spotify album using the embed metadata endpoint.
    pub async fn album_embed(&self, album_id: &str) -> Result<PlaylistDetail, String> {
        let clean_id = extract_spotify_id(album_id);
        let url = format!("https://open.spotify.com/embed/album/{clean_id}");
        let html = self
            .http
            .get(&url)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .text()
            .await
            .map_err(|e| e.to_string())?;

        let data = extract_next_data(&html)?;
        let entity = &data["props"]["pageProps"]["state"]["data"]["entity"];
        if entity.is_null() {
            return Err("Spotify album entity not found".into());
        }

        let title = entity["title"].as_str().or_else(|| entity["name"].as_str()).unwrap_or("Spotify Album").to_string();
        let cover = extract_cover(entity);

        let mut tracks = Vec::new();
        if let Some(track_list) = entity["trackList"].as_array() {
            for item in track_list {
                let tid = item["uri"]
                    .as_str()
                    .map(|u| u.replace("spotify:track:", ""))
                    .unwrap_or_else(|| format!("sp_{}", tracks.len()));
                let t_title = item["title"].as_str().unwrap_or("Untitled").to_string();
                let t_artist = item["subtitle"].as_str().unwrap_or("Unknown").to_string();
                let dur = item["duration"].as_u64().unwrap_or(0);
                let preview_url = item["audioPreview"]["url"].as_str().map(String::from);

                tracks.push(Track {
                    id: tid.clone(),
                    provider: "spotify".into(),
                    title: t_title.clone(),
                    artist: t_artist.clone(),
                    album: Some(title.clone()),
                    duration_ms: dur,
                    cover: cover.clone(),
                    stream_ref: json!({
                        "spotifyId": tid,
                        "title": t_title,
                        "artist": t_artist,
                        "previewUrl": preview_url,
                    }),
                    liked: false,
                    permalink: Some(format!("https://open.spotify.com/track/{tid}")),
                    artist_id: None,
                    artists: vec![ArtistRef { id: None, name: t_artist }],
                    release_date: None,
                });
            }
        }

        Ok(PlaylistDetail {
            meta: PlaylistMeta {
                id: clean_id,
                provider: "spotify".into(),
                title,
                track_count: tracks.len() as u64,
                cover,
            },
            tracks,
        })
    }
}

#[derive(Debug)]
struct SavedPage { tracks: Vec<Track>, count: usize, total: Option<u64> }
fn parse_saved_page(body: &Value, web: bool) -> Option<SavedPage> {
    if body["errors"].as_array().is_some_and(|errors| !errors.is_empty()) { return None; }
    let page = if web { &body["data"]["me"]["library"]["tracks"] } else { body };
    let items = page["items"].as_array()?;
    let tracks = items.iter().filter_map(|item| {
        let mut track = if web { parse_pathfinder_track(item) } else { parse_api_track(&item["track"]) }?;
        track.liked = true;
        Some(track)
    }).collect();
    Some(SavedPage { tracks, count: items.len(), total: page[if web { "totalCount" } else { "total" }].as_u64() })
}
fn parse_api_user(body: &Value) -> Option<SpotifyUser> {
    let id = body["id"].as_str().filter(|id| !id.is_empty())?;
    Some(SpotifyUser { id: id.into(), display_name: body["display_name"].as_str().unwrap_or(id).into(),
        avatar_url: body["images"].as_array().and_then(|items| items.first()).and_then(|item| item["url"].as_str()).map(str::to_owned),
        product: body["product"].as_str().map(str::to_owned) })
}
fn parse_web_user(body: &Value) -> Option<SpotifyUser> {
    let profile = &body["data"]["me"]["profile"];
    let id = profile["username"].as_str().filter(|id| !id.is_empty())?;
    Some(SpotifyUser { id: id.into(), display_name: profile["name"].as_str().unwrap_or(id).into(),
        avatar_url: profile["avatar"]["sources"].as_array().and_then(|items| items.first()).and_then(|item| item["url"].as_str()).map(str::to_owned), product: None })
}
async fn collect_saved_pages<F, Fut>(mut page: F) -> Result<Vec<Track>, String>
where F: FnMut(u32) -> Fut, Fut: std::future::Future<Output = Result<SavedPage, String>> {
    let mut all = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for offset in (0..20000).step_by(50) {
        let batch = page(offset).await?;
        if batch.count == 0 { return Ok(all); }
        let parsed = batch.tracks.len();
        let before = all.len();
        for track in batch.tracks { if seen.insert(track.id.clone()) { all.push(track); } }
        if parsed > 0 && all.len() == before { return Err("spotify_liked_pagination_stalled".into()); }
        if batch.total.is_some_and(|total| offset as u64 + batch.count as u64 >= total) { return Ok(all); }
    }
    Err("spotify_liked_limit".into())
}
#[cfg(test)]
async fn collect_liked_pages<F, Fut>(mut page: F) -> Result<Vec<Track>, String>
where F: FnMut(u32) -> Fut, Fut: std::future::Future<Output = Result<Vec<Track>, String>> {
    collect_saved_pages(|offset| { let future = page(offset); async move { let tracks = future.await?; Ok(SavedPage { count: tracks.len(), tracks, total: None }) } }).await
}

#[cfg(test)]
mod liked_paging_tests {
    use super::*;
    fn track(id: &str) -> Track { serde_json::from_value(json!({"id":id,"provider":"spotify","title":"Song","artist":"Artist","streamRef":{}})).unwrap() }
    #[test]
    fn web_library_uses_wrapper_uri_and_current_duration_field() {
        let body = json!({"data":{"me":{"library":{"tracks":{"totalCount":1,"items":[{
            "track":{"_uri":"spotify:track:abc", "data":{"__typename":"Track","name":"Song",
                "duration":{"totalMilliseconds":180500},"artists":{"items":[{"uri":"spotify:artist:a","profile":{"name":"Artist"}}]},
                "albumOfTrack":{"name":"Album","coverArt":{"sources":[{"url":"https://example.com/cover.jpg"}]}}}}
        }]}}}}});
        let page = parse_saved_page(&body, true).unwrap();
        assert_eq!(page.count, 1);
        assert_eq!(page.total, Some(1));
        assert_eq!(page.tracks[0].id, "abc");
        assert_eq!(page.tracks[0].duration_ms, 180500);
        assert_eq!(page.tracks[0].artist, "Artist");
        assert!(parse_saved_page(&json!({"errors":[{"message":"Unauthorized"}]}), true).is_none());
    }
    #[test]
    fn anonymous_profile_is_not_a_connected_account() {
        assert!(parse_web_user(&json!({"data":{"me":null}})).is_none());
        assert!(parse_api_user(&json!({"error":{"status":401}})).is_none());
        let user = parse_web_user(&json!({"data":{"me":{"profile":{"username":"user1","name":"Name"}}}})).unwrap();
        assert_eq!(user.id, "user1");
    }
    #[tokio::test]
    async fn unavailable_page_still_advances_to_later_tracks() {
        let tracks = collect_saved_pages(|offset| async move {
            Ok(match offset {
                0 => SavedPage { tracks: vec![], count: 50, total: Some(51) },
                _ => SavedPage { tracks: vec![track("last")], count: 1, total: Some(51) }
            })
        }).await.unwrap();
        assert_eq!(tracks.len(), 1);
    }
    #[tokio::test]
    async fn reads_later_pages_even_when_some_items_were_unavailable() {
        let mut offsets = Vec::new();
        let tracks = collect_liked_pages(|offset| {
            offsets.push(offset);
            let batch = match offset { 0 => vec![track("a")], 50 => vec![track("b")], _ => vec![] };
            async { Ok(batch) }
        }).await.unwrap();
        assert_eq!(offsets, vec![0,50,100]);
        assert_eq!(tracks.len(), 2);
    }
    #[tokio::test]
    async fn failed_or_repeated_pages_do_not_become_partial_shared_libraries() {
        assert!(collect_liked_pages(|_| async { Ok(vec![track("same")]) }).await.is_err());
        assert!(collect_liked_pages(|offset| async move { if offset==0 { Ok(vec![track("a")]) } else { Err("network".into()) } }).await.is_err());
    }
}

fn extract_cover(entity: &Value) -> Option<String> {
    if let Some(arr) = entity["visualIdentity"]["image"].as_array() {
        if let Some(url) = arr
            .iter()
            .max_by_key(|img| img["maxWidth"].as_u64().unwrap_or(0))
            .or_else(|| arr.first())
            .and_then(|img| img["url"].as_str())
        {
            return Some(url.to_string());
        }
    }
    if let Some(arr) = entity["coverArt"]["sources"].as_array() {
        if let Some(url) = arr.first().and_then(|s| s["url"].as_str()) {
            return Some(url.to_string());
        }
    }
    None
}

fn extract_next_data(html: &str) -> Result<Value, String> {
    let re = Regex::new(r#"<script id="__NEXT_DATA__"[^>]*>(.*?)</script>"#).unwrap();
    if let Some(caps) = re.captures(html) {
        if let Some(m) = caps.get(1) {
            let json: Value = serde_json::from_str(m.as_str()).map_err(|e| e.to_string())?;
            return Ok(json);
        }
    }
    Err("Failed to parse Spotify embed __NEXT_DATA__".into())
}

fn extract_spotify_id(s: &str) -> String {
    let s = s.trim();
    let clean = s.split('?').next().unwrap_or(s);
    let clean = clean.split('#').next().unwrap_or(clean).trim_end_matches('/');

    if let Some(rest) = clean.strip_prefix("spotify:track:") {
        return rest.to_string();
    }
    if let Some(rest) = clean.strip_prefix("spotify:playlist:") {
        return rest.to_string();
    }
    if let Some(rest) = clean.strip_prefix("spotify:album:") {
        return rest.to_string();
    }
    if let Some(rest) = clean.strip_prefix("spotify:artist:") {
        return rest.to_string();
    }

    for segment in ["/track/", "/playlist/", "/album/", "/artist/"] {
        if let Some(pos) = clean.find(segment) {
            let id_part = &clean[pos + segment.len()..];
            let id = id_part.split('/').next().unwrap_or(id_part);
            return id.to_string();
        }
    }

    clean
        .split('/')
        .filter(|p| !p.is_empty())
        .last()
        .unwrap_or(clean)
        .to_string()
}

fn parse_pathfinder_track(data: &Value) -> Option<Track> {
    let obj = if data["track"]["data"].is_object() {
        &data["track"]["data"]
    } else if data["track"].is_object() {
        &data["track"]
    } else if data["data"].is_object() {
        &data["data"]
    } else if data["item"]["data"].is_object() {
        &data["item"]["data"]
    } else {
        data
    };
    let uri = obj["uri"].as_str().or_else(|| obj["id"].as_str())
        .or_else(|| data["track"]["_uri"].as_str()).or_else(|| data["_uri"].as_str())?;
    if obj["__typename"].as_str().is_some_and(|name| name != "Track") { return None; }
    let id = uri.strip_prefix("spotify:track:").unwrap_or(uri).to_string();
    if id.is_empty() {
        return None;
    }
    let title = obj["name"].as_str().unwrap_or("Unknown").to_string();

    let mut artists = Vec::new();
    if let Some(items) = obj["artists"]["items"].as_array().or_else(|| obj["artists"].as_array()) {
        for a in items {
            let name = a["profile"]["name"].as_str()
                .or_else(|| a["name"].as_str())
                .unwrap_or("Unknown")
                .to_string();
            let aid = a["uri"].as_str().map(|u| u.strip_prefix("spotify:artist:").unwrap_or(u).to_string());
            artists.push(ArtistRef { id: aid, name });
        }
    }
    let artist_str = if !artists.is_empty() {
        artists.iter().map(|a| a.name.as_str()).collect::<Vec<_>>().join(", ")
    } else {
        "Unknown artist".into()
    };

    let album_obj = if obj["albumOfTrack"].is_object() {
        &obj["albumOfTrack"]
    } else {
        &obj["album"]
    };
    let album = album_obj["name"].as_str().map(String::from);
    let cover = album_obj["coverArt"]["sources"]
        .as_array()
        .or_else(|| album_obj["images"].as_array())
        .and_then(|arr| arr.first())
        .and_then(|img| img["url"].as_str())
        .map(String::from);

    let duration_ms = obj["duration"]["milliseconds"]
        .as_u64()
        .or_else(|| obj["duration"]["totalMilliseconds"].as_u64())
        .or_else(|| obj["duration_ms"].as_u64())
        .unwrap_or(0);

    Some(Track {
        id: id.clone(),
        provider: "spotify".into(),
        title: title.clone(),
        artist: artist_str.clone(),
        album,
        duration_ms,
        cover,
        stream_ref: json!({
            "spotifyId": id,
            "title": title,
            "artist": artist_str,
        }),
        liked: true,
        permalink: Some(format!("https://open.spotify.com/track/{id}")),
        artist_id: artists.first().and_then(|a| a.id.clone()),
        artists,
        release_date: None,
    })
}

fn parse_api_track(item: &Value) -> Option<Track> {
    let id = item["id"].as_str()?.to_string();
    let title = item["name"].as_str()?.to_string();
    let artists: Vec<ArtistRef> = item["artists"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|a| {
                    let name = a["name"].as_str()?.to_string();
                    let aid = a["id"].as_str().map(String::from);
                    Some(ArtistRef { id: aid, name })
                })
                .collect()
        })
        .unwrap_or_default();

    let artist = if !artists.is_empty() {
        artists.iter().map(|a| a.name.as_str()).collect::<Vec<_>>().join(", ")
    } else {
        "Unknown artist".into()
    };

    let album = item["album"]["name"].as_str().map(String::from);
    let release_date = item["album"]["release_date"].as_str().map(String::from);
    let cover = item["album"]["images"]
        .as_array()
        .and_then(|arr| arr.first())
        .and_then(|img| img["url"].as_str())
        .map(String::from);
    let duration_ms = item["duration_ms"].as_u64().unwrap_or(0);
    let preview_url = item["preview_url"].as_str().map(String::from);

    Some(Track {
        id: id.clone(),
        provider: "spotify".into(),
        title: title.clone(),
        artist: artist.clone(),
        album,
        duration_ms,
        cover,
        stream_ref: json!({
            "spotifyId": id,
            "title": title,
            "artist": artist,
            "previewUrl": preview_url,
        }),
        liked: false,
        permalink: Some(format!("https://open.spotify.com/track/{id}")),
        artist_id: artists.first().and_then(|a| a.id.clone()),
        artists,
        release_date,
    })
}
