/// Yandex pipeline smoke test: search → resolve → proxy stream.
/// Run: YOXIUM_TOKEN=... cargo run --example ya_smoke [query]
use yoxium_lib::media_server::{encode_ref, MediaServer};
use yoxium_lib::providers::yandex::Yandex;

#[tokio::main]
async fn main() {
    let token = std::env::var("YOXIUM_TOKEN").expect("YOXIUM_TOKEN");
    let query = std::env::args().nth(1).unwrap_or_else(|| "fish d2s1".into());
    let started = std::time::Instant::now();
    let step = |name: &str| println!("[{:>7.3}s] {name}", started.elapsed().as_secs_f64());

    let http = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .unwrap();
    let ya = Yandex::new(http.clone(), token);

    let tracks = ya.search(&query, 5, 0).await.expect("search");
    step(&format!("search: {} tracks", tracks.len()));
    let Some(track) = tracks.first().cloned() else {
        eprintln!("no results");
        std::process::exit(1);
    };
    println!("  - {} — {} ({} ms) cover: {:?}",
        track.artist, track.title, track.duration_ms,
        track.cover.as_deref().map(|c| &c[c.len().saturating_sub(20)..]));

    let direct = ya.resolve_download(&track.id).await.expect("resolve");
    step("resolved direct link");

    // Run the blocking proxy test off the async context.
    let result = std::thread::spawn(move || {
        let port = MediaServer::new().start().unwrap();
        let url = format!("http://127.0.0.1:{port}/p/{}", encode_ref(&direct));
        let client = reqwest::blocking::Client::new();
        let mut resp = client.get(&url).header("Range", "bytes=0-").send().unwrap();
        let summary = format!(
            "[{:>7.3}s] proxy {} (len {:?})",
            started.elapsed().as_secs_f64(),
            resp.status(),
            resp.content_length(),
        );
        let mut buf = vec![0u8; 262144];
        let n = std::io::Read::read(&mut resp, &mut buf).unwrap_or(0);
        (summary, n)
    })
    .join()
    .unwrap();
    println!("{}", result.0);
    step(&format!("streamed {} bytes", result.1));
    println!("YA SMOKE OK");
}
