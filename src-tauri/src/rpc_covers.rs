use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

const FREEIMAGE_API_KEY: &str = "6d207e02198a847aa98d0a2a901485a5";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CoverCacheData {
    pub entries: HashMap<String, String>,
}

pub struct CoverCache {
    path: Option<PathBuf>,
    data: Mutex<CoverCacheData>,
    in_flight: Mutex<std::collections::HashSet<String>>,
}

impl CoverCache {
    pub fn new(app_data_dir: Option<PathBuf>) -> Self {
        let path = app_data_dir.map(|p| p.join("rpc_cover_cache.json"));
        let data = path
            .as_ref()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<CoverCacheData>(&raw).ok())
            .unwrap_or_default();
        Self {
            path,
            data: Mutex::new(data),
            in_flight: Mutex::new(std::collections::HashSet::new()),
        }
    }

    pub fn get(&self, key: &str) -> Option<String> {
        let guard = self.data.lock().unwrap();
        guard.entries.get(key).cloned()
    }

    pub fn try_start_resolving(&self, key: &str) -> bool {
        let mut in_flight = self.in_flight.lock().unwrap();
        in_flight.insert(key.to_string())
    }

    pub fn finish_resolving(&self, key: &str) {
        let mut in_flight = self.in_flight.lock().unwrap();
        in_flight.remove(key);
    }

    pub fn insert(&self, key: String, url: String) {
        let mut guard = self.data.lock().unwrap();
        guard.entries.insert(key, url);
        // Limit cache size to 1000 items to prevent unbounded file growth
        if guard.entries.len() > 1000 {
            let to_remove: Vec<_> = guard.entries.keys().take(100).cloned().collect();
            for k in to_remove {
                guard.entries.remove(&k);
            }
        }
        if let Some(path) = &self.path {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if let Ok(raw) = serde_json::to_vec(&*guard) {
                let tmp = path.with_extension(format!("tmp.{}", std::process::id()));
                if std::fs::write(&tmp, raw).is_ok() {
                    let _ = std::fs::rename(tmp, path);
                }
            }
        }
    }
}

/// Decodes image bytes and returns (bytes, mime_type) from a data URI, raw base64, or local file.
pub fn extract_image_bytes(cover_str: &str) -> Option<(Vec<u8>, &'static str)> {
    let trimmed = cover_str.trim();
    if trimmed.is_empty() {
        return None;
    }

    // 1. Data URI: data:image/jpeg;base64,...
    if let Some(rest) = trimmed.strip_prefix("data:") {
        if let Some((header, b64)) = rest.split_once(";base64,") {
            let mime = if header.contains("png") {
                "image/png"
            } else if header.contains("webp") {
                "image/webp"
            } else if header.contains("gif") {
                "image/gif"
            } else {
                "image/jpeg"
            };
            use base64::Engine;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(b64.trim())
                .ok()?;
            if bytes.is_empty() || bytes.len() > 10 * 1024 * 1024 {
                return None;
            }
            return Some((bytes, mime));
        }
        return None;
    }

    // 2. Local file path or file:// URI
    let file_path_str = trimmed.strip_prefix("file://").unwrap_or(trimmed);
    let path = std::path::Path::new(file_path_str);
    if path.is_file() {
        if let Ok(bytes) = std::fs::read(path) {
            if !bytes.is_empty() && bytes.len() <= 10 * 1024 * 1024 {
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                let mime = match ext.as_str() {
                    "png" => "image/png",
                    "webp" => "image/webp",
                    "gif" => "image/gif",
                    _ => "image/jpeg",
                };
                return Some((bytes, mime));
            }
        }
    }

    // 3. Raw base64 string
    use base64::Engine;
    if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(trimmed) {
        if !bytes.is_empty() && bytes.len() <= 10 * 1024 * 1024 {
            let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
                "image/png"
            } else if bytes.starts_with(b"RIFF") && bytes.len() >= 12 && &bytes[8..12] == b"WEBP" {
                "image/webp"
            } else if bytes.starts_with(b"GIF8") {
                "image/gif"
            } else {
                "image/jpeg"
            };
            return Some((bytes, mime));
        }
    }

    None
}

/// Compute MD5 key for image bytes: "img:<md5_hex>"
pub fn image_cache_key(bytes: &[u8]) -> String {
    use md5::{Digest, Md5};
    format!("img:{:x}", Md5::digest(bytes))
}

/// Compute metadata key: "meta:<artist>:<title>"
pub fn meta_cache_key(artist: &str, title: &str) -> String {
    format!(
        "meta:{}:{}",
        artist.trim().to_lowercase(),
        title.trim().to_lowercase()
    )
}

/// Uploads an image to freeimage.host using the public API key.
/// Returns direct image URL (e.g. https://iili.io/...).
pub async fn upload_to_freeimage(http: &reqwest::Client, bytes: &[u8]) -> Result<String, String> {
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    let resp = http
        .post("https://freeimage.host/api/1/upload")
        .timeout(std::time::Duration::from_secs(12))
        .form(&[
            ("key", FREEIMAGE_API_KEY),
            ("action", "upload"),
            ("source", &b64),
            ("format", "json"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if resp.status().is_success() {
        let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        if let Some(url) = json["image"]["url"].as_str() {
            if (url.starts_with("https://") || url.starts_with("http://")) && url.len() <= 256 {
                return Ok(url.to_string());
            }
        }
    }
    Err("freeimage_failed".into())
}

/// Fallback uploader to uguu.se (24-48h retention).
/// Returns direct image URL (e.g. https://n.uguu.se/...).
pub async fn upload_to_uguu(
    http: &reqwest::Client,
    bytes: Vec<u8>,
    mime: &str,
) -> Result<String, String> {
    let ext = match mime {
        "image/png" => "png",
        "image/webp" => "webp",
        "image/gif" => "gif",
        _ => "jpg",
    };
    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name(format!("cover.{ext}"))
        .mime_str(mime)
        .map_err(|e| e.to_string())?;
    let form = reqwest::multipart::Form::new().part("files[]", part);

    let resp = http
        .post("https://uguu.se/upload.php")
        .timeout(std::time::Duration::from_secs(12))
        .multipart(form)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if resp.status().is_success() {
        let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        if let Some(files) = json["files"].as_array() {
            if let Some(first) = files.first() {
                if let Some(url) = first["url"].as_str() {
                    if (url.starts_with("https://") || url.starts_with("http://"))
                        && url.len() <= 256
                    {
                        return Ok(url.to_string());
                    }
                }
            }
        }
    }
    Err("uguu_failed".into())
}

/// Queries iTunes Search API for official high-resolution album artwork.
pub async fn search_itunes_artwork(
    http: &reqwest::Client,
    artist: &str,
    title: &str,
) -> Result<String, String> {
    let clean_artist = artist.trim();
    let clean_title = title.trim();
    if clean_artist.is_empty()
        || clean_artist.eq_ignore_ascii_case("Local Music")
        || clean_title.is_empty()
    {
        return Err("missing_metadata".into());
    }
    let query = format!("{clean_artist} {clean_title}");
    let resp = http
        .get("https://itunes.apple.com/search")
        .timeout(std::time::Duration::from_secs(8))
        .query(&[
            ("term", query.as_str()),
            ("entity", "song"),
            ("limit", "1"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if resp.status().is_success() {
        let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        if let Some(results) = json["results"].as_array() {
            if let Some(first) = results.first() {
                if let Some(artwork) = first["artworkUrl100"].as_str() {
                    let high_res = artwork.replace("100x100bb", "512x512bb");
                    if (high_res.starts_with("https://") || high_res.starts_with("http://"))
                        && high_res.len() <= 256
                    {
                        return Ok(high_res);
                    }
                }
            }
        }
    }
    Err("itunes_not_found".into())
}

/// Resolves a local track's cover art by trying embedded image upload (primary freeimage.host,
/// fallback uguu.se) or online metadata lookup via iTunes. Caches the result on success.
pub async fn resolve_local_cover(
    http: &reqwest::Client,
    cache: &CoverCache,
    cover_data: Option<&str>,
    artist: &str,
    title: &str,
) -> Option<String> {
    // 1. Try embedded or custom cover image data
    if let Some(raw) = cover_data {
        if let Some((bytes, mime)) = extract_image_bytes(raw) {
            let key = image_cache_key(&bytes);
            if let Some(cached) = cache.get(&key) {
                return Some(cached);
            }

            // Primary uploader: freeimage.host (backed by Cloudflare CDN on iili.io)
            match upload_to_freeimage(http, &bytes).await {
                Ok(url) => {
                    cache.insert(key, url.clone());
                    return Some(url);
                }
                Err(err) => {
                    log::debug!("freeimage.host upload failed: {err}, trying uguu fallback");
                }
            }

            // Secondary uploader: uguu.se
            match upload_to_uguu(http, bytes, mime).await {
                Ok(url) => {
                    cache.insert(key, url.clone());
                    return Some(url);
                }
                Err(err) => {
                    log::debug!("uguu.se upload failed: {err}");
                }
            }
        }
    }

    // 2. Try online search via iTunes Search API if metadata is available
    let meta_key = meta_cache_key(artist, title);
    if let Some(cached) = cache.get(&meta_key) {
        return Some(cached);
    }

    if let Ok(url) = search_itunes_artwork(http, artist, title).await {
        cache.insert(meta_key, url.clone());
        return Some(url);
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_image_bytes_data_uri() {
        let sample = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        let res = extract_image_bytes(sample);
        assert!(res.is_some());
        let (bytes, mime) = res.unwrap();
        assert_eq!(mime, "image/png");
        assert_eq!(bytes.len(), 70);
    }

    #[test]
    fn test_extract_image_bytes_raw_base64() {
        let sample = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
        let res = extract_image_bytes(sample);
        assert!(res.is_some());
        let (bytes, mime) = res.unwrap();
        assert_eq!(mime, "image/png");
        assert_eq!(bytes.len(), 70);
    }

    #[test]
    fn test_extract_image_bytes_invalid() {
        assert!(extract_image_bytes("").is_none());
        assert!(extract_image_bytes("   ").is_none());
        assert!(extract_image_bytes("not a base64 or file").is_none());
    }

    #[test]
    fn test_cache_keys() {
        let key1 = image_cache_key(b"test image data");
        assert!(key1.starts_with("img:"));

        let key2 = meta_cache_key("  Linkin Park  ", "  Numb  ");
        assert_eq!(key2, "meta:linkin park:numb");
    }

    #[test]
    fn test_cover_cache_persistence() {
        let dir = std::env::temp_dir().join(format!("yoxium_cache_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);

        let cache = CoverCache::new(Some(dir.clone()));
        assert_eq!(cache.get("img:abc"), None);

        cache.insert("img:abc".into(), "https://iili.io/abc.jpg".into());
        assert_eq!(cache.get("img:abc"), Some("https://iili.io/abc.jpg".into()));

        // Re-read from disk to test persistence
        let cache2 = CoverCache::new(Some(dir.clone()));
        assert_eq!(cache2.get("img:abc"), Some("https://iili.io/abc.jpg".into()));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
