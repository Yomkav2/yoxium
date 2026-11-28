use crate::models::{ArtistProfile, ArtistRef, PlaylistDetail, PlaylistMeta, Track};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Arc;
use tokio::sync::Mutex;

const YTM_BASE: &str = "https://music.youtube.com/youtubei/v1";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtHomeSection {
    pub title: String,
    pub items: Vec<Track>,
    pub playlists: Vec<PlaylistMeta>,
}

#[derive(Clone)]
pub struct YouTubeMusicProvider {
    http: reqwest::Client,
    cookie: Arc<Mutex<Option<String>>>,
    invidious_instance: String,
}

impl YouTubeMusicProvider {
    pub fn new(http: reqwest::Client, cookie: Option<String>) -> Self {
        Self {
            http,
            cookie: Arc::new(Mutex::new(cookie)),
            invidious_instance: "https://yt.chocolatemoo53.com".into(),
        }
    }

    pub async fn set_cookie(&self, cookie: Option<String>) {
        let mut c = self.cookie.lock().await;
        *c = cookie;
    }

    pub async fn get_cookie(&self) -> Option<String> {
        self.cookie.lock().await.clone()
    }

    fn make_context(&self) -> Value {
        json!({
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": "1.20240422.01.00",
                "hl": "ru",
                "gl": "RU"
            }
        })
    }

    async fn post_innertube(&self, endpoint: &str, body: &Value) -> Result<Value, String> {
        let cookie_guard = self.cookie.lock().await;
        let mut req = self
            .http
            .post(format!("{YTM_BASE}/{endpoint}?alt=json"))
            .header("Content-Type", "application/json")
            .header(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            )
            .header("Referer", "https://music.youtube.com/")
            .header("Origin", "https://music.youtube.com");

        if let Some(cookie) = &*cookie_guard {
            if !cookie.trim().is_empty() {
                req = req.header("Cookie", cookie.trim());
            }
        }

        let resp: Value = req
            .json(body)
            .send()
            .await
            .map_err(|e| format!("InnerTube request failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("InnerTube parse error: {e}"))?;

        Ok(resp)
    }

    /// Search for songs/tracks
    pub async fn search(&self, query: &str, _limit: u32) -> Result<Vec<Track>, String> {
        let body = json!({
            "context": self.make_context(),
            "query": query,
            // Filter parameter specifically targeting Songs
            "params": "EgWKAQIIAWoKEAkQChAFEAMQBA%3D%3D"
        });

        let resp = self.post_innertube("search", &body).await?;
        let tracks = extract_tracks_recursive(&resp);
        Ok(tracks)
    }

    /// Fetch Home sections with recommendations
    pub async fn home_sections(&self) -> Result<Vec<YtHomeSection>, String> {
        let body = json!({
            "context": self.make_context(),
            "browseId": "FEmusic_home"
        });

        let resp = self.post_innertube("browse", &body).await?;
        let mut sections = Vec::new();

        if let Some(sec_contents) = resp["contents"]["singleColumnBrowseResultsRenderer"]["tabs"][0]
            ["tabRenderer"]["content"]["sectionListRenderer"]["contents"]
            .as_array()
        {
            for sec in sec_contents {
                let carousel = &sec["musicCarouselShelfRenderer"];
                if carousel.is_null() {
                    continue;
                }
                let title = carousel["header"]["musicCarouselShelfBasicHeaderRenderer"]["title"]["runs"][0]["text"]
                    .as_str()
                    .unwrap_or("Рекомендации")
                    .to_string();

                let mut tracks = Vec::new();
                let mut playlists = Vec::new();

                if let Some(items) = carousel["contents"].as_array() {
                    for item in items {
                        if let Some(tr) = parse_responsive_item(&item["musicResponsiveListItemRenderer"]) {
                            tracks.push(tr);
                        } else if let Some(two_row) = item.get("musicTwoRowItemRenderer") {
                            let item_title = two_row["title"]["runs"][0]["text"]
                                .as_str()
                                .unwrap_or("")
                                .to_string();
                            let cover = two_row["thumbnailRenderer"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
                                .as_array()
                                .and_then(|arr| arr.last())
                                .and_then(|t| t["url"].as_str())
                                .map(String::from);

                            if let Some(vid) = two_row["navigationEndpoint"]["watchEndpoint"]["videoId"].as_str() {
                                let artist = two_row["subtitle"]["runs"][0]["text"].as_str().unwrap_or("YouTube Music").to_string();
                                tracks.push(Track {
                                    id: vid.to_string(),
                                    provider: "ytmusic".into(),
                                    title: item_title,
                                    artist: artist.clone(),
                                    album: None,
                                    duration_ms: 0,
                                    cover,
                                    stream_ref: json!({ "videoId": vid }),
                                    liked: false,
                                    permalink: Some(format!("https://music.youtube.com/watch?v={vid}")),
                                    artist_id: None,
                                    artists: vec![ArtistRef { id: None, name: artist }],
                                    release_date: None,
                                });
                            } else if let Some(browse_id) = two_row["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str() {
                                playlists.push(PlaylistMeta {
                                    id: browse_id.to_string(),
                                    provider: "ytmusic".into(),
                                    title: item_title,
                                    track_count: 0,
                                    cover,
                                });
                            }
                        }
                    }
                }

                if !tracks.is_empty() || !playlists.is_empty() {
                    sections.push(YtHomeSection {
                        title,
                        items: tracks,
                        playlists,
                    });
                }
            }
        }

        Ok(sections)
    }

    /// Fetch playlist details
    pub async fn playlist(&self, id: &str) -> Result<PlaylistDetail, String> {
        let browse_id = if id.starts_with("VL") {
            id.to_string()
        } else if id.starts_with("PL") || id.starts_with("RD") {
            format!("VL{id}")
        } else {
            id.to_string()
        };

        let body = json!({
            "context": self.make_context(),
            "browseId": browse_id
        });

        let resp = self.post_innertube("browse", &body).await?;

        let title = resp["contents"]["twoColumnBrowseResultsRenderer"]["tabs"][0]["tabRenderer"]["content"]
            ["sectionListRenderer"]["contents"][0]["musicResponsiveHeaderRenderer"]["title"]["runs"][0]["text"]
            .as_str()
            .or_else(|| {
                resp["header"]["musicResponsiveHeaderRenderer"]["title"]["runs"][0]["text"].as_str()
            })
            .or_else(|| {
                resp["header"]["musicDetailHeaderRenderer"]["title"]["runs"][0]["text"].as_str()
            })
            .unwrap_or("YouTube Playlist")
            .to_string();

        let cover = resp["header"]["musicResponsiveHeaderRenderer"]["thumbnail"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
            .as_array()
            .and_then(|arr| arr.last())
            .and_then(|t| t["url"].as_str())
            .map(String::from);

        let tracks = extract_tracks_recursive(&resp);
        let track_count = tracks.len() as u64;

        Ok(PlaylistDetail {
            meta: PlaylistMeta {
                id: id.to_string(),
                provider: "ytmusic".into(),
                title,
                track_count,
                cover,
            },
            tracks,
        })
    }

    /// Fetch artist profile and top tracks
    pub async fn artist_info(&self, artist_id: &str) -> Result<ArtistProfile, String> {
        let body = json!({
            "context": self.make_context(),
            "browseId": artist_id
        });

        let resp = self.post_innertube("browse", &body).await?;

        let name = resp["header"]["musicImmersiveHeaderRenderer"]["title"]["runs"][0]["text"]
            .as_str()
            .or_else(|| resp["header"]["musicVisualHeaderRenderer"]["title"]["runs"][0]["text"].as_str())
            .unwrap_or("YouTube Artist")
            .to_string();

        let cover = resp["header"]["musicImmersiveHeaderRenderer"]["thumbnail"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
            .as_array()
            .and_then(|arr| arr.last())
            .and_then(|t| t["url"].as_str())
            .map(String::from);

        let description = resp["header"]["musicImmersiveHeaderRenderer"]["description"]["runs"][0]["text"]
            .as_str()
            .map(String::from);

        let tracks = extract_tracks_recursive(&resp);

        Ok(ArtistProfile {
            id: artist_id.to_string(),
            provider: "ytmusic".into(),
            name,
            cover,
            description,
            genres: Vec::new(),
            tracks_count: Some(tracks.len() as u64),
            top_tracks: tracks.clone(),
            albums: Vec::new(),
            all_tracks: tracks,
        })
    }

    /// User playlists (when authenticated with Cookie)
    pub async fn user_playlists(&self) -> Result<Vec<PlaylistMeta>, String> {
        let body = json!({
            "context": self.make_context(),
            "browseId": "FEmusic_liked_playlists"
        });

        let resp = self.post_innertube("browse", &body).await?;
        let mut list = Vec::new();

        if let Some(items) = resp["contents"]["singleColumnBrowseResultsRenderer"]["tabs"][0]["tabRenderer"]["content"]["sectionListRenderer"]["contents"][0]["gridRenderer"]["items"].as_array() {
            for item in items {
                if let Some(two_row) = item.get("musicTwoRowItemRenderer") {
                    let title = two_row["title"]["runs"][0]["text"].as_str().unwrap_or("").to_string();
                    let id = two_row["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str().unwrap_or("").to_string();
                    let cover = two_row["thumbnailRenderer"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
                        .as_array()
                        .and_then(|arr| arr.last())
                        .and_then(|t| t["url"].as_str())
                        .map(String::from);

                    if !id.is_empty() {
                        list.push(PlaylistMeta {
                            id,
                            provider: "ytmusic".into(),
                            title,
                            track_count: 0,
                            cover,
                        });
                    }
                }
            }
        }
        Ok(list)
    }

    /// User liked tracks (browse Liked Music playlist `VLLM`)
    pub async fn liked_tracks(&self) -> Result<Vec<Track>, String> {
        self.playlist("VLLM").await.map(|d| d.tracks)
    }

    /// Resolve audio stream via Invidious stream proxy with fast parallel timeout,
    /// or fall back quickly to cross-matching.
    pub async fn resolve_stream_url(&self, video_id: &str) -> Result<String, String> {
        let candidate_urls = vec![
            format!("{}/latest_version?id={video_id}&itag=140&local=true", self.invidious_instance),
            format!("https://yt.drgnz.club/latest_version?id={video_id}&itag=140&local=true"),
            format!("https://inv.nadeko.net/latest_version?id={video_id}&itag=140&local=true"),
        ];

        let mut tasks = Vec::new();
        for url in candidate_urls {
            let client = self.http.clone();
            tasks.push(tokio::spawn(async move {
                let res = client
                    .head(&url)
                    .timeout(std::time::Duration::from_millis(800))
                    .send()
                    .await;
                if let Ok(resp) = res {
                    if resp.status().is_success() || resp.status().is_redirection() {
                        return Ok(url);
                    }
                }
                Err(())
            }));
        }

        for task in tasks {
            if let Ok(Ok(url)) = task.await {
                return Ok(url);
            }
        }

        Err("No fast YouTube audio stream proxy available, falling back to matched stream".into())
    }
}

fn parse_responsive_item(r: &Value) -> Option<Track> {
    if r.is_null() {
        return None;
    }

    let video_id = r["playlistItemData"]["videoId"]
        .as_str()
        .or_else(|| {
            r["overlay"]["musicItemThumbnailOverlayRenderer"]["content"]["musicPlayButtonRenderer"]["playNavigationEndpoint"]["watchEndpoint"]["videoId"].as_str()
        })
        .or_else(|| {
            r["flexColumns"][0]["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"][0]["navigationEndpoint"]["watchEndpoint"]["videoId"].as_str()
        })?;

    let title = r["flexColumns"][0]["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"][0]["text"].as_str()?.to_string();

    let runs = r["flexColumns"][1]["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"].as_array()?;
    let artist = runs.first().and_then(|r| r["text"].as_str()).unwrap_or("YouTube Music").to_string();
    let album = runs.get(2).and_then(|r| r["text"].as_str()).map(String::from);

    let duration_ms = runs.last()
        .and_then(|r| r["text"].as_str())
        .and_then(parse_duration_str)
        .unwrap_or(0);

    let cover = r["thumbnail"]["musicThumbnailRenderer"]["thumbnail"]["thumbnails"]
        .as_array()
        .and_then(|arr| arr.last())
        .and_then(|t| t["url"].as_str())
        .map(String::from);

    Some(Track {
        id: video_id.to_string(),
        provider: "ytmusic".into(),
        title,
        artist: artist.clone(),
        album,
        duration_ms,
        cover,
        stream_ref: json!({ "videoId": video_id }),
        liked: false,
        permalink: Some(format!("https://music.youtube.com/watch?v={video_id}")),
        artist_id: None,
        artists: vec![ArtistRef { id: None, name: artist }],
        release_date: None,
    })
}

fn parse_duration_str(s: &str) -> Option<u64> {
    let parts: Vec<&str> = s.split(':').collect();
    if parts.len() == 2 {
        let min: u64 = parts[0].trim().parse().ok()?;
        let sec: u64 = parts[1].trim().parse().ok()?;
        Some((min * 60 + sec) * 1000)
    } else if parts.len() == 3 {
        let hr: u64 = parts[0].trim().parse().ok()?;
        let min: u64 = parts[1].trim().parse().ok()?;
        let sec: u64 = parts[2].trim().parse().ok()?;
        Some((hr * 3600 + min * 60 + sec) * 1000)
    } else {
        None
    }
}

fn extract_tracks_recursive(val: &Value) -> Vec<Track> {
    let mut tracks = Vec::new();
    find_responsive_items(val, &mut tracks);
    tracks
}

fn find_responsive_items(val: &Value, tracks: &mut Vec<Track>) {
    match val {
        Value::Object(map) => {
            if let Some(item) = map.get("musicResponsiveListItemRenderer") {
                if let Some(t) = parse_responsive_item(item) {
                    tracks.push(t);
                }
            } else {
                for v in map.values() {
                    find_responsive_items(v, tracks);
                }
            }
        }
        Value::Array(arr) => {
            for v in arr {
                find_responsive_items(v, tracks);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_duration() {
        assert_eq!(parse_duration_str("3:45"), Some(225000));
        assert_eq!(parse_duration_str("1:02:10"), Some(3730000));
    }

    #[tokio::test]
    async fn test_ytmusic_live_search() {
        let http = reqwest::Client::new();
        let ytm = YouTubeMusicProvider::new(http, None);
        let tracks = ytm.search("daft punk get lucky", 5).await.expect("ytmusic search");
        assert!(!tracks.is_empty());
        assert_eq!(tracks[0].provider, "ytmusic");
        assert!(!tracks[0].title.is_empty());
        assert!(!tracks[0].artist.is_empty());
    }

    #[tokio::test]
    async fn test_ytmusic_live_home_sections() {
        let http = reqwest::Client::new();
        let ytm = YouTubeMusicProvider::new(http, None);
        let sections = ytm.home_sections().await.expect("home sections");
        assert!(!sections.is_empty());
    }
}
