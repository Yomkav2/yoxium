/// Full SoundCloud pipeline smoke test: client_id discovery → search →
/// resolve → stream through the local media server (incl. Range).
/// Run: cargo run --example sc_smoke ["fish d2s1"]
use yoxium_lib::media_server::{encode_ref, MediaServer};
use yoxium_lib::providers::soundcloud::SoundCloud;
use yoxium_lib::models::Track;

fn main() {
    let query = std::env::args().nth(1).unwrap_or_else(|| "fish d2s1".into());
    let started = std::time::Instant::now();
    let step = |name: &str| println!("[{:>7.3}s] {name}", started.elapsed().as_secs_f64());

    let _http = reqwest::blocking::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .unwrap();
    step("http client built");

    // 1. Discovery (public logic is async in the app; replicate with blocking).
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    let sc = rt.block_on(async {
        let async_http = reqwest::Client::builder()
            .connect_timeout(std::time::Duration::from_secs(10))
            .timeout(std::time::Duration::from_secs(25))
            .build()
            .unwrap();
        let sc = SoundCloud::new(async_http, None);
        // search internally ensures the client_id (discovery + validation)
        sc.search(&query, 5, 0)
            .await
            .map(|tracks| (sc, tracks))
            .map_err(|e| format!("search failed: {e}"))
    });
    let (_sc, tracks) = match sc {
        Ok(v) => v,
        Err(e) => {
            eprintln!("FAIL: {e}");
            std::process::exit(1);
        }
    };
    step(&format!("discovery + search '{}': {} tracks", query, tracks.len()));
    for t in tracks.iter().take(3) {
        println!("  - {} — {} ({} ms) protocol={:?}", t.artist, t.title, t.duration_ms, t.stream_ref["protocol"]);
    }
    let Some(track): Option<Track> = tracks.first().cloned() else {
        eprintln!("no results");
        std::process::exit(1);
    };

    // 2. Resolve the direct CDN url (async in the app; the transcoding fetch).
    let direct = rt.block_on(async {
        let async_http = reqwest::Client::builder()
            .connect_timeout(std::time::Duration::from_secs(10))
            .timeout(std::time::Duration::from_secs(25))
            .build()
            .unwrap();
        let sc = SoundCloud::new(async_http, None);
        sc.resolve(&track.stream_ref)
            .await
            .map_err(|e| format!("resolve failed: {e}"))
    });
    let direct = match direct {
        Ok(v) => v,
        Err(e) => {
            eprintln!("FAIL: {e}");
            std::process::exit(1);
        }
    };
    step(&format!("resolved: {}", &direct[..direct.len().min(90)]));

    // 3. Stream through the local media server like the webview would.
    let port = MediaServer::new().start().unwrap();
    let url = format!("http://127.0.0.1:{port}/p/{}", encode_ref(&direct));
    step("media server started");
    println!("PROXY_URL={url}");

    let client = reqwest::blocking::Client::new();
    let resp = client
        .get(&url)
        .header("Range", "bytes=0-")
        .send()
        .expect("proxy request");
    println!(
        "[{:>7.3}s] proxy status {} (content-length {:?}, content-range {:?})",
        started.elapsed().as_secs_f64(),
        resp.status(),
        resp.content_length(),
        resp.headers().get("content-range").and_then(|v| v.to_str().ok()),
    );
    for (k, v) in resp.headers().iter() {
        println!("    H: {}: {}", k, v.to_str().unwrap_or("?"));
    }

    // Read the first 512 KB with a hard deadline so a stall can't hang us.
    let mut reader = resp;
    let mut buf = [0u8; 65536];
    let mut total = 0usize;
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(20);
    while total < 512 * 1024 {
        if std::time::Instant::now() > deadline {
            eprintln!("FAIL: streaming stalled after {total} bytes");
            std::process::exit(1);
        }
        match reader.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => total += n,
            Err(e) => {
                eprintln!("FAIL: read error after {total}: {e}");
                std::process::exit(1);
            }
        }
    }
    step(&format!("streamed {total} bytes through the proxy"));
    if std::env::var("HOLD").is_ok() {
        println!("HOLDING SERVER OPEN for 60s (url above)");
        std::thread::sleep(std::time::Duration::from_secs(60));
    }
    println!("SC SMOKE OK");
}

use std::io::Read;
// HOLD=1 keeps the server alive for manual GStreamer tests
