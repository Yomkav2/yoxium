use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use std::io::Read;
use std::sync::{Arc, Mutex, OnceLock};
use tauri::http::header;

/// Token captured by the SoundCloud browser-login window, delivered through
/// the `/sc-auth` local route and polled by the frontend.
static SC_OAUTH_TOKEN: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn sc_oauth_slot() -> &'static Mutex<Option<String>> {
    SC_OAUTH_TOKEN.get_or_init(|| Mutex::new(None))
}

/// Takes the captured SoundCloud token, if any.
pub fn take_sc_oauth_token() -> Option<String> {
    sc_oauth_slot().lock().unwrap().take()
}

#[derive(Debug, Clone)]
pub struct SpotifyOAuthPayload {
    pub token: String,
    pub name: Option<String>,
    pub avatar: Option<String>,
    pub client_token: Option<String>,
}

static SPOTIFY_OAUTH_PAYLOAD: OnceLock<Mutex<Option<SpotifyOAuthPayload>>> = OnceLock::new();

fn spotify_oauth_slot() -> &'static Mutex<Option<SpotifyOAuthPayload>> {
    SPOTIFY_OAUTH_PAYLOAD.get_or_init(|| Mutex::new(None))
}

pub fn take_spotify_oauth_payload() -> Option<SpotifyOAuthPayload> {
    spotify_oauth_slot().lock().unwrap().take()
}

static SPOTIFY_REFRESH: OnceLock<Mutex<Option<(String, Option<SpotifyOAuthPayload>)>>> = OnceLock::new();
fn spotify_refresh_slot() -> &'static Mutex<Option<(String, Option<SpotifyOAuthPayload>)>> {
    SPOTIFY_REFRESH.get_or_init(|| Mutex::new(None))
}
pub fn begin_spotify_refresh(nonce: String) { *spotify_refresh_slot().lock().unwrap() = Some((nonce, None)); }
pub fn finish_spotify_refresh(nonce: &str) { let mut slot = spotify_refresh_slot().lock().unwrap(); if slot.as_ref().is_some_and(|s| s.0 == nonce) { *slot = None; } }
pub fn take_spotify_refresh(nonce: &str) -> Option<SpotifyOAuthPayload> {
    let mut slot = spotify_refresh_slot().lock().unwrap();
    slot.as_mut().filter(|s| s.0 == nonce).and_then(|s| s.1.take())
}

/// Токен, пойманный локальным роутом /yoxi-login при входе через YOXI HUB.
#[derive(Debug, Clone)]
pub struct YoxiumLogin {
    pub token: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
}

static YOXIUM_LOGIN: OnceLock<Mutex<Option<YoxiumLogin>>> = OnceLock::new();

fn yoxium_login_slot() -> &'static Mutex<Option<YoxiumLogin>> {
    YOXIUM_LOGIN.get_or_init(|| Mutex::new(None))
}

/// Забирает результат входа, если он есть.
pub fn take_yoxium_login() -> Option<YoxiumLogin> {
    yoxium_login_slot().lock().unwrap().take()
}

static DEEZER_ARL: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn deezer_arl_slot() -> &'static Mutex<Option<String>> {
    DEEZER_ARL.get_or_init(|| Mutex::new(None))
}

pub fn take_deezer_arl() -> Option<String> {
    deezer_arl_slot().lock().unwrap().take()
}

#[derive(Debug, Clone)]
pub struct VkAuthPayload {
    pub token: String,
    pub user_id: Option<u64>,
}

static VK_AUTH: OnceLock<Mutex<Option<VkAuthPayload>>> = OnceLock::new();

fn vk_auth_slot() -> &'static Mutex<Option<VkAuthPayload>> {
    VK_AUTH.get_or_init(|| Mutex::new(None))
}

pub fn take_vk_auth() -> Option<VkAuthPayload> {
    vk_auth_slot().lock().unwrap().take()
}

static YTMUSIC_COOKIE: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn ytmusic_cookie_slot() -> &'static Mutex<Option<String>> {
    YTMUSIC_COOKIE.get_or_init(|| Mutex::new(None))
}

pub fn take_ytmusic_cookie() -> Option<String> {
    ytmusic_cookie_slot().lock().unwrap().take()
}

/// Local HTTP media server (127.0.0.1, ephemeral port).
///
/// WebKitGTK plays plain HTTP media perfectly through GStreamer (true
/// streaming + Range seeking), while custom URI schemes force whole files
/// into memory and can freeze the webview. So audio is served over loopback:
/// requests are proxied to the provider CDN with the client's Range header
/// forwarded, and the upstream byte stream is piped straight through —
/// nothing is buffered.
pub struct MediaServer {
    client: Arc<reqwest::blocking::Client>,
}

impl MediaServer {
    pub fn new() -> Self {
        // No gzip here: transparent decompression would break Content-Length
        // passthrough, and audio CDNs don't compress anyway.
        let client = reqwest::blocking::Client::builder()
            .connect_timeout(std::time::Duration::from_secs(10))
            .build()
            .expect("failed to build media client");
        Self { client: Arc::new(client) }
    }

    /// Binds and starts the accept loop. Returns the bound port.
    pub fn start(self) -> Result<u16, String> {
        let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
        let port = server
            .server_addr()
            .to_ip()
            .map(|a| a.port())
            .ok_or("no bind addr")?;
        let server = Arc::new(server);
        let client = self.client;
        std::thread::spawn(move || loop {
            match server.recv() {
                // Thread per request: media loading and seeking open parallel
                // connections, and a stalled read must not block others.
                Ok(request) => {
                    let client = client.clone();
                    std::thread::spawn(move || {
                        let _ = handle(client, request);
                    });
                }
                Err(_) => break,
            }
        });
        Ok(port)
    }
}

fn handle(
    client: Arc<reqwest::blocking::Client>,
    mut request: tiny_http::Request,
) -> Result<(), String> {
    let response: tiny_http::Response<Box<dyn Read + Send>> =
        if request.url().starts_with("/sc-auth") {
            handle_sc_auth(&mut request)
        } else if request.url().starts_with("/sp-refresh/") {
            handle_sp_auth(&mut request)
        } else if request.url().starts_with("/sp-auth") {
            handle_sp_auth(&mut request)
        } else if request.url().starts_with("/deezer-auth") {
            handle_deezer_auth(&mut request)
        } else if request.url().starts_with("/vk-auth") {
            handle_vk_auth(&mut request)
        } else if request.url().starts_with("/ytmusic-auth") {
            handle_ytmusic_auth(&mut request)
        } else if request.url().starts_with("/yoxi-login") {
            handle_yoxi_login(&mut request)
        } else if request.url().starts_with("/local/") {
            handle_local_file(&mut request)
        } else {
            match proxy(&client, &mut request) {
                Ok(resp) => resp,
                Err(e) => {
                    let text = format!("media error: {e}");
                    tiny_http::Response::new(
                        tiny_http::StatusCode(502),
                        vec![],
                        Box::new(std::io::Cursor::new(text.into_bytes())),
                        None,
                        None,
                    )
                }
            }
        };
    request.respond(response).map_err(|e| e.to_string())
}

fn handle_local_file(request: &mut tiny_http::Request) -> tiny_http::Response<Box<dyn Read + Send>> {
    let url = request.url().to_string();
    let encoded = url.strip_prefix("/local/").unwrap_or(&url);
    let path_str = match B64.decode(encoded) {
        Ok(bytes) => String::from_utf8(bytes).unwrap_or_else(|_| urldecode(encoded)),
        Err(_) => urldecode(encoded),
    };
    let path = std::path::Path::new(&path_str);
    let file = match std::fs::File::open(path) {
        Ok(f) => f,
        Err(e) => {
            return tiny_http::Response::new(
                tiny_http::StatusCode(404),
                vec![],
                Box::new(std::io::Cursor::new(format!("File not found: {e}").into_bytes())),
                None,
                None,
            );
        }
    };

    let file_len = file.metadata().map(|m| m.len()).unwrap_or(0);
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let mime = match ext.as_str() {
        "mp3" => "audio/mpeg",
        "flac" => "audio/flac",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "m4a" | "aac" => "audio/mp4",
        "mp4" => "video/mp4",
        _ => "audio/mpeg",
    };

    let range_hdr = request
        .headers()
        .iter()
        .find(|h| h.field.equiv("Range"))
        .map(|h| h.value.as_str().to_string());

    if let Some(range) = range_hdr {
        if let Some(spec) = range.strip_prefix("bytes=") {
            let (start_str, end_str) = spec.split_once('-').unwrap_or((spec, ""));
            let start: u64 = start_str.trim().parse().unwrap_or(0);
            let end: u64 = if end_str.trim().is_empty() {
                file_len.saturating_sub(1)
            } else {
                end_str.trim().parse().unwrap_or(file_len.saturating_sub(1))
            };
            let end = end.min(file_len.saturating_sub(1));
            if start <= end && file_len > 0 {
                use std::io::Seek;
                let mut seekable = file;
                let _ = seekable.seek(std::io::SeekFrom::Start(start));
                let length = end - start + 1;
                let reader = seekable.take(length);

                return tiny_http::Response::new(
                    tiny_http::StatusCode(206),
                    vec![
                        tiny_http::Header::from_bytes(&b"Content-Type"[..], mime.as_bytes()).unwrap(),
                        tiny_http::Header::from_bytes(
                            &b"Content-Range"[..],
                            format!("bytes {start}-{end}/{file_len}").as_bytes(),
                        )
                        .unwrap(),
                        tiny_http::Header::from_bytes(&b"Content-Length"[..], length.to_string().as_bytes()).unwrap(),
                        tiny_http::Header::from_bytes(&b"Accept-Ranges"[..], &b"bytes"[..]).unwrap(),
                        tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
                    ],
                    Box::new(reader) as Box<dyn Read + Send>,
                    Some(length as usize),
                    None,
                )
                .with_chunked_threshold(usize::MAX);
            }
        }
    }

    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], mime.as_bytes()).unwrap(),
            tiny_http::Header::from_bytes(&b"Content-Length"[..], file_len.to_string().as_bytes()).unwrap(),
            tiny_http::Header::from_bytes(&b"Accept-Ranges"[..], &b"bytes"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        ],
        Box::new(file) as Box<dyn Read + Send>,
        Some(file_len as usize),
        None,
    )
    .with_chunked_threshold(usize::MAX)
}

/// Captures the OAuth token posted by the SoundCloud auth webview and shows
/// a "done" page. The frontend polls `soundcloud_oauth_poll` to pick it up.
fn handle_sc_auth(
    request: &mut tiny_http::Request,
) -> tiny_http::Response<Box<dyn Read + Send>> {
    let url = request.url().to_string();
    let token = url
        .split_once("token=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .map(|v| urldecode(v))
        .filter(|v| !v.is_empty());
    let ok = token.is_some();
    if let Some(t) = token {
        *sc_oauth_slot().lock().unwrap() = Some(t);
    }
    let text = if ok {
        "✅ Yoxium: токен получен — это окно можно закрыть"
    } else {
        "Yoxium: токен не найден"
    };
    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/html; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        ],
        Box::new(std::io::Cursor::new(text.as_bytes().to_vec())),
        Some(text.len()),
        None,
    )
}

/// Captures the OAuth token posted by the Spotify auth webview and shows
/// a "done" page. The frontend polls `spotify_oauth_poll` to pick it up.
fn handle_sp_auth(
    request: &mut tiny_http::Request,
) -> tiny_http::Response<Box<dyn Read + Send>> {
    let url = request.url().to_string();
    let token = url
        .split_once("token=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .map(|v| urldecode(v))
        .filter(|v| !v.is_empty());
    let name = url
        .split_once("name=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .map(|v| urldecode(v))
        .filter(|v| !v.is_empty());
    let avatar = url
        .split_once("avatar=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .map(|v| urldecode(v))
        .filter(|v| !v.is_empty());

    let ok = token.is_some();
    if let Some(t) = token {
        let clean = t.trim().strip_prefix("Bearer ").unwrap_or(&t).trim().to_string();
        let client_token = url.split_once("clientToken=").map(|(_, v)| urldecode(v.split('&').next().unwrap_or_default())).filter(|v| !v.is_empty());
        let payload = SpotifyOAuthPayload { token: clean, name, avatar, client_token };
        if let Some(nonce) = url.strip_prefix("/sp-refresh/").and_then(|s| s.split('?').next()) {
            let mut slot = spotify_refresh_slot().lock().unwrap();
            if let Some((expected, value)) = slot.as_mut() { if expected == nonce { *value = Some(payload); } }
        } else {
            *spotify_oauth_slot().lock().unwrap() = Some(payload);
        }
    }
    let html = if ok {
        "<!doctype html><html><body style='background:#111;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><div style='text-align:center'><h2>✅ Yoxium: Spotify авторизован!</h2><p style='color:#aaa'>Окно закроется автоматически...</p></div><script>setTimeout(function(){ window.close(); }, 600);</script></body></html>"
    } else {
        "<!doctype html><html><body style='background:#111;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><h2>❌ Ошибка: токен Spotify не найден</h2></body></html>"
    };
    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/html; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        ],
        Box::new(std::io::Cursor::new(html.as_bytes().to_vec())),
        Some(html.len()),
        None,
    )
}

fn handle_yoxi_login(request: &mut tiny_http::Request) -> tiny_http::Response<Box<dyn Read + Send>> {
    let url = request.url().to_string();
    let pick = |key: &str| -> Option<String> {
        url.split_once(&format!("{key}="))
            .map(|(_, v)| v.split('&').next().unwrap_or_default())
            .map(urldecode)
            .filter(|v| !v.is_empty())
    };

    let payload = YoxiumLogin {
        token: pick("token"),
        state: pick("state"),
        error: pick("error"),
    };

    let ok = payload.token.is_some() && payload.error.is_none();
    *yoxium_login_slot().lock().unwrap() = Some(payload);

    let html = if ok {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><div style='text-align:center'><h2>✅ Yoxium: вход выполнен</h2><p style='color:#aaa'>Окно закроется автоматически...</p></div><script>setTimeout(function(){ window.close(); }, 600);</script></body></html>"
    } else {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><h2>❌ Не удалось войти</h2></body></html>"
    };

    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/html; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        ],
        Box::new(std::io::Cursor::new(html.as_bytes().to_vec())),
        Some(html.len()),
        None,
    )
}

fn handle_deezer_auth(request: &mut tiny_http::Request) -> tiny_http::Response<Box<dyn Read + Send>> {
    let url = request.url().to_string();
    let arl = url
        .split_once("arl=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .map(urldecode)
        .filter(|v| !v.is_empty());
    let ok = arl.is_some();
    if let Some(a) = arl {
        *deezer_arl_slot().lock().unwrap() = Some(a);
    }
    let html = if ok {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><div style='text-align:center'><h2>✅ Yoxium: Deezer подключен</h2><p style='color:#aaa'>Окно закроется автоматически...</p></div><script>setTimeout(function(){ window.close(); }, 600);</script></body></html>"
    } else {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><h2>❌ ARL не найден</h2></body></html>"
    };
    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/html; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        ],
        Box::new(std::io::Cursor::new(html.as_bytes().to_vec())),
        Some(html.len()),
        None,
    )
}

fn handle_vk_auth(request: &mut tiny_http::Request) -> tiny_http::Response<Box<dyn Read + Send>> {
    let url = request.url().to_string();
    let token = url
        .split_once("token=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .map(urldecode)
        .filter(|v| !v.is_empty());
    let user_id = url
        .split_once("user_id=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .and_then(|v| v.parse::<u64>().ok());

    let ok = token.is_some();
    if let Some(t) = token {
        *vk_auth_slot().lock().unwrap() = Some(VkAuthPayload {
            token: t,
            user_id,
        });
    }
    let html = if ok {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><div style='text-align:center'><h2>✅ Yoxium: VK Музыка подключена</h2><p style='color:#aaa'>Окно закроется автоматически...</p></div><script>setTimeout(function(){ window.close(); }, 600);</script></body></html>"
    } else {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><h2>❌ Токен VK не найден</h2></body></html>"
    };
    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/html; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        ],
        Box::new(std::io::Cursor::new(html.as_bytes().to_vec())),
        Some(html.len()),
        None,
    )
}

fn handle_ytmusic_auth(request: &mut tiny_http::Request) -> tiny_http::Response<Box<dyn Read + Send>> {
    let url = request.url().to_string();
    let cookie = url
        .split_once("cookie=")
        .map(|(_, v)| v.split('&').next().unwrap_or_default())
        .map(urldecode)
        .filter(|v| !v.is_empty());
    let ok = cookie.is_some();
    if let Some(c) = cookie {
        *ytmusic_cookie_slot().lock().unwrap() = Some(c);
    }
    let html = if ok {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><div style='text-align:center'><h2>✅ Yoxium: YouTube Music подключен</h2><p style='color:#aaa'>Окно закроется автоматически...</p></div><script>setTimeout(function(){ window.close(); }, 600);</script></body></html>"
    } else {
        "<!doctype html><html><body style='background:#000;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'><h2>❌ Куки YouTube Music не найдены</h2></body></html>"
    };
    tiny_http::Response::new(
        tiny_http::StatusCode(200),
        vec![
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/html; charset=utf-8"[..]).unwrap(),
            tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]).unwrap(),
        ],
        Box::new(std::io::Cursor::new(html.as_bytes().to_vec())),
        Some(html.len()),
        None,
    )
}

fn urldecode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                if let Ok(b) = u8::from_str_radix(hex, 16) {
                    out.push(b);
                    i += 3;
                } else {
                    out.push(bytes[i]);
                    i += 1;
                }
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8(out).unwrap_or_default()
}

fn proxy(
    client: &reqwest::blocking::Client,
    request: &mut tiny_http::Request,
) -> Result<tiny_http::Response<Box<dyn Read + Send>>, String> {
    if *request.method() != tiny_http::Method::Get {
        return Err("GET only".into());
    }
    let path = request.url().to_string();
    let b64 = path.strip_prefix("/p/").ok_or("bad proxy path")?;
    let remote = String::from_utf8(B64.decode(b64).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    if !remote.starts_with("https://") {
        return Err("refused non-https upstream".into());
    }

    let range_header = request
        .headers()
        .iter()
        .find(|h| h.field.equiv("Range"))
        .map(|h| h.value.as_str().to_string());
    let mut upstream_req = client
        .get(&remote)
        .header(header::USER_AGENT, crate::providers::soundcloud::UA);
    if let Some(range) = range_header {
        upstream_req = upstream_req.header(header::RANGE, range);
    }
    let upstream = upstream_req.send().map_err(|e| e.to_string())?;
    // Audio CDNs sometimes omit Content-Length on 206 responses; without it
    // tiny_http would switch to chunked transfer, which the webview's media
    // stack handles badly. Content-Range gives us the exact length instead.
    let content_length = upstream
        .content_length()
        .or_else(|| content_range_length(&upstream));

    // Gather passthrough headers while `upstream` is still borrowed.
    let mut passthrough = Vec::new();
    for name in [&header::CONTENT_TYPE, &header::CONTENT_RANGE, &header::ACCEPT_RANGES] {
        if let Some(v) = upstream.headers().get(name).and_then(|v| v.to_str().ok()) {
            if let Ok(h) = tiny_http::Header::from_bytes(name.as_str(), v) {
                passthrough.push(h);
            }
        }
    }
    // Allow the webview (different origin) to read stream data via WebAudio
    // for the visualizer.
    if let Ok(h) = tiny_http::Header::from_bytes(&b"Access-Control-Allow-Origin"[..], &b"*"[..]) {
        passthrough.push(h);
    }

    let status_code = tiny_http::StatusCode(upstream.status().as_u16());
    // Exact length keeps Range/seek semantics intact; the upstream reader
    // yields exactly this many bytes for a 206.
    //
    // tiny_http defaults to chunked transfer for anything above 32 KiB even
    // when the length is known — the webview's media stack (GStreamer) stalls
    // on chunked 206 responses, so force identity encoding.
    Ok(tiny_http::Response::new(
        status_code,
        passthrough,
        Box::new(upstream) as Box<dyn Read + Send>,
        content_length.map(|l| l as usize),
        None,
    )
    .with_chunked_threshold(usize::MAX))
}

/// Encodes a remote CDN url into a proxy path segment.
pub fn encode_ref(url: &str) -> String {
    B64.encode(url.as_bytes())
}

/// Parses `bytes 0-1549372/1549373` into the range length.
fn content_range_length(resp: &reqwest::blocking::Response) -> Option<u64> {
    let value = resp.headers().get(header::CONTENT_RANGE)?.to_str().ok()?;
    let range = value.split('=').nth(1)?;
    let spec = range.split('/').next()?;
    let (start, end) = spec.split_once('-')?;
    let start: u64 = start.trim().parse().ok()?;
    let end: u64 = end.trim().parse().ok()?;
    Some(end.saturating_sub(start) + 1)
}

#[cfg(test)]
mod spotify_refresh_tests {
    #[test]
    fn background_refresh_is_scoped_to_its_pending_request() {
        super::begin_spotify_refresh("test-refresh-request".into());
        assert!(super::take_spotify_refresh("old-request").is_none());
        super::finish_spotify_refresh("old-request");
        assert!(super::spotify_refresh_slot().lock().unwrap().is_some());
        super::finish_spotify_refresh("test-refresh-request");
        assert!(super::spotify_refresh_slot().lock().unwrap().is_none());
    }
}
