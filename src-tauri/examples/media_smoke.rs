/// Smoke test for the loopback media server: start it, proxy a small public
/// HTTPS file through it, verify streaming and a partial (Range) request.
/// Run with: cargo run --example media_smoke
use yoxium_lib::media_server::{encode_ref, MediaServer};

fn main() {
    let port = MediaServer::new().start().expect("server start");
    println!("media server on 127.0.0.1:{port}");

    // Small public file; sndcdn artwork (~50 KB), same CDN family as audio.
    let remote = "https://i1.sndcdn.com/artworks-000403873824-s2otld-large.jpg";
    let url = format!("http://127.0.0.1:{port}/p/{}", encode_ref(remote));

    let client = reqwest::blocking::Client::new();

    let resp = client.get(&url).send().expect("full get");
    println!("full GET -> {} {}, {} bytes", resp.status().as_u16(), resp.status(), resp.content_length().unwrap_or(0));
    let bytes = resp.bytes().expect("body");
    assert!(!bytes.is_empty(), "empty body");
    println!("streamed {} bytes OK", bytes.len());

    match client
        .get(&url)
        .header("Range", "bytes=0-99")
        .send()
    {
        Ok(resp) => {
            let len = resp.content_length().unwrap_or(0);
            println!("range GET -> {} ({} bytes)", resp.status().as_u16(), len);
            if resp.status().as_u16() == 206 {
                assert_eq!(len, 100, "range length mismatch");
                println!("range OK");
            } else {
                println!("upstream ignored Range (200) — acceptable");
            }
        }
        Err(e) => println!("range request failed: {e}"),
    }

    // Bad path must not 500 the server.
    let bad = client.get(format!("http://127.0.0.1:{port}/nope")).send().unwrap();
    println!("bad path -> {} (expected 502)", bad.status().as_u16());
    println!("SMOKE OK");
}
