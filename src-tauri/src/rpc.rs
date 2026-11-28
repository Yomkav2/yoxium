use crate::models::RpcState;
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::{mpsc, watch};

const DISCORD_APP_ID: &str = "1554804248259330070";
const ACTIVITY_LISTENING: i64 = 2;
const MAX_FRAME_SIZE: usize = 64 * 1024;

#[derive(Clone)]
struct Snapshot {
    state: Option<RpcState>,
    received_at: Instant,
    enabled: bool,
}

/// A single latest-value mailbox: delayed Discord replies cannot create a queue
/// of old tracks or pause states. Toggling RPC retains the latest player state.
#[derive(Clone)]
pub struct RpcHandle {
    tx: watch::Sender<Snapshot>,
}

impl RpcHandle {
    pub fn spawn(enabled: bool) -> Self {
        let (tx, rx) = watch::channel(Snapshot {
            state: None,
            received_at: Instant::now(),
            enabled,
        });
        std::thread::spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build();
            match runtime {
                Ok(runtime) => runtime.block_on(rpc_loop(rx)),
                Err(err) => log::warn!("Discord RPC runtime: {err}"),
            }
        });
        Self { tx }
    }

    pub fn update(&self, state: RpcState) {
        self.tx.send_modify(|latest| {
            latest.state = Some(state);
            latest.received_at = Instant::now();
        });
    }

    pub fn clear(&self) {
        self.tx.send_modify(|latest| {
            latest.state = None;
            latest.received_at = Instant::now();
        });
    }

    pub fn update_cover_if_matching(&self, artist: &str, title: &str, cover_url: &str) {
        self.tx.send_modify(|latest| {
            if let Some(ref mut st) = latest.state {
                if let Some(ref mut tr) = st.track {
                    if tr.artist == artist && tr.title == title {
                        tr.cover = Some(cover_url.to_string());
                    }
                }
            }
        });
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.tx.send_modify(|latest| latest.enabled = enabled);
    }
}

#[derive(Clone, Copy)]
struct Timing {
    response_timeout: Duration,
    min_update_interval: Duration,
    heartbeat: Duration,
}

const TIMING: Timing = Timing {
    response_timeout: Duration::from_secs(8),
    min_update_interval: Duration::from_millis(500),
    heartbeat: Duration::from_secs(15),
};

async fn rpc_loop(mut rx: watch::Receiver<Snapshot>) {
    let mut first_endpoint = 0;
    loop {
        if rx.has_changed().is_err() {
            return;
        }
        if !rx.borrow().enabled {
            if rx.changed().await.is_err() {
                return;
            }
            continue;
        }
        match connect(first_endpoint).await {
            Ok(stream) => {
                if let Err(err) = run_connection(stream, &mut rx, TIMING).await {
                    log::debug!("Discord RPC reconnect: {err}");
                }
            }
            Err(err) => log::debug!("Discord RPC unavailable: {err}"),
        }
        first_endpoint = (first_endpoint + 1) % 10;
        if rx.has_changed().is_err() {
            return;
        }
        // Do not spin on a broken endpoint. New state is retained by watch.
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(3)) => {},
            changed = rx.changed() => if changed.is_err() { return; },
        }
    }
}

#[derive(Debug)]
struct Frame {
    opcode: u32,
    body: Vec<u8>,
}

// Keep the frame reader alive across state updates. Cancelling read_exact on a
// partially received frame would otherwise desynchronize the IPC byte stream.
struct ReaderTask(tokio::task::JoinHandle<()>);
impl Drop for ReaderTask {
    fn drop(&mut self) {
        self.0.abort();
    }
}

async fn run_connection<S>(
    stream: S,
    rx: &mut watch::Receiver<Snapshot>,
    timing: Timing,
) -> Result<(), String>
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    let (mut reader, mut writer) = tokio::io::split(stream);
    let (frames_tx, mut frames) = mpsc::channel(8);
    let _reader_task = ReaderTask(tokio::spawn(async move {
        loop {
            let frame = read_frame(&mut reader).await;
            let failed = frame.is_err();
            if frames_tx.send(frame).await.is_err() || failed {
                break;
            }
        }
    }));
    write_json(
        &mut writer,
        0,
        &json!({ "v": 1, "client_id": DISCORD_APP_ID }),
        timing.response_timeout,
    )
    .await?;

    let mut ready = false;
    let mut dirty = true;
    let mut pending: Option<(String, tokio::time::Instant)> = None;
    let mut next_send = tokio::time::Instant::now();
    let mut heartbeat_at = next_send;
    let handshake_deadline = next_send + timing.response_timeout;
    loop {
        if rx.has_changed().is_err() {
            return Ok(());
        }
        if !rx.borrow().enabled {
            if ready {
                write_json(&mut writer, 1, &json!({
                    "cmd": "SET_ACTIVITY", "args": { "pid": std::process::id(), "activity": null },
                    "nonce": "disabled",
                }), timing.response_timeout).await?;
            }
            return Ok(());
        }
        let now = tokio::time::Instant::now();
        if ready && pending.is_none() && now >= next_send && (dirty || now >= heartbeat_at) {
            let latest = rx.borrow_and_update().clone();
            let payload =
                build_activity_payload(latest.state.as_ref(), latest.received_at.elapsed());
            write_json(&mut writer, 1, &payload, timing.response_timeout).await?;
            pending = Some((
                payload["nonce"].as_str().unwrap().to_owned(),
                tokio::time::Instant::now() + timing.response_timeout,
            ));
            dirty = false;
            next_send = tokio::time::Instant::now() + timing.min_update_interval;
            heartbeat_at = tokio::time::Instant::now() + timing.heartbeat;
        }
        let deadline = if !ready {
            handshake_deadline
        } else if let Some((_, deadline)) = &pending {
            *deadline
        } else if dirty {
            next_send
        } else {
            heartbeat_at
        };
        tokio::select! {
            changed = rx.changed() => {
                if changed.is_err() { return Ok(()); }
                dirty = true;
            }
            frame = frames.recv() => {
                let frame = frame.ok_or("Discord reader stopped")??;
                match frame.opcode {
                    3 => write_frame(&mut writer, 4, &frame.body, timing.response_timeout).await?,
                    4 => {},
                    2 => return Err("Discord closed the connection".into()),
                    1 => {
                        let body: Value = serde_json::from_slice(&frame.body).map_err(|e| e.to_string())?;
                        if !ready && body["evt"] == "READY" {
                            ready = true;
                        } else if pending.as_ref().is_some_and(|(nonce, _)| body["nonce"].as_str() == Some(nonce.as_str())) {
                            if body["evt"] == "ERROR" {
                                return Err(format!("Discord rejected SET_ACTIVITY: {}", body["data"]));
                            }
                            if body["cmd"] == "SET_ACTIVITY" { pending = None; }
                        }
                    }
                    _ => return Err("Unknown Discord IPC opcode".into()),
                }
            }
            _ = tokio::time::sleep_until(deadline) => {
                if !ready || pending.is_some() { return Err("Discord response timeout".into()); }
            }
        }
    }
}

trait AsyncIpc: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> AsyncIpc for T {}

// Retry other Discord installations before returning to a pipe that opened but stalled.
fn endpoint_order(first: usize) -> impl Iterator<Item = usize> { (0..10).map(move |offset| (first + offset) % 10) }

async fn connect(first_endpoint: usize) -> Result<Box<dyn AsyncIpc>, String> {
    #[cfg(unix)]
    {
        let mut bases = Vec::new();
        for key in ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"] {
            if let Ok(value) = std::env::var(key) {
                bases.push(std::path::PathBuf::from(value));
            }
        }
        bases.push(format!("/run/user/{}", unix_uid()).into());
        bases.push("/tmp".into());
        for base in bases {
            for subdir in ["", "app/com.discordapp.Discord", "snap.discord"] {
                for i in endpoint_order(first_endpoint) {
                    let path = base.join(subdir).join(format!("discord-ipc-{i}"));
                    if let Ok(Ok(stream)) = tokio::time::timeout(
                        Duration::from_millis(100),
                        tokio::net::UnixStream::connect(path),
                    )
                    .await
                    {
                        return Ok(Box::new(stream));
                    }
                }
            }
        }
        Err("Discord socket not found".into())
    }
    #[cfg(windows)]
    {
        // Tokio uses overlapped named-pipe I/O: a missing reply cannot block the
        // RPC worker indefinitely as std::fs::File::read_exact did on Windows.
        for i in endpoint_order(first_endpoint) {
            let path = format!(r"\\.\pipe\discord-ipc-{i}");
            if let Ok(stream) = tokio::net::windows::named_pipe::ClientOptions::new().open(path) {
                return Ok(Box::new(stream));
            }
        }
        Err("Discord pipe not found".into())
    }
}

#[cfg(unix)]
fn unix_uid() -> u32 {
    std::fs::read_to_string("/proc/self/status")
        .ok()
        .and_then(|s| {
            s.lines()
                .find(|l| l.starts_with("Uid:"))
                .and_then(|l| l.split_whitespace().nth(1).and_then(|v| v.parse().ok()))
        })
        .unwrap_or(1000)
}

async fn write_json<W: AsyncWrite + Unpin>(
    writer: &mut W,
    opcode: u32,
    payload: &Value,
    timeout: Duration,
) -> Result<(), String> {
    write_frame(
        writer,
        opcode,
        &serde_json::to_vec(payload).map_err(|e| e.to_string())?,
        timeout,
    )
    .await
}

async fn write_frame<W: AsyncWrite + Unpin>(
    writer: &mut W,
    opcode: u32,
    body: &[u8],
    timeout: Duration,
) -> Result<(), String> {
    let mut bytes = Vec::with_capacity(8 + body.len());
    bytes.extend_from_slice(&opcode.to_le_bytes());
    bytes.extend_from_slice(&(body.len() as u32).to_le_bytes());
    bytes.extend_from_slice(body);
    tokio::time::timeout(timeout, writer.write_all(&bytes))
        .await
        .map_err(|_| "Discord write timeout".to_string())?
        .map_err(|e| e.to_string())
}

async fn read_frame<R: AsyncRead + Unpin>(reader: &mut R) -> Result<Frame, String> {
    let mut header = [0; 8];
    reader
        .read_exact(&mut header)
        .await
        .map_err(|e| e.to_string())?;
    let opcode = u32::from_le_bytes(header[..4].try_into().unwrap());
    let len = u32::from_le_bytes(header[4..].try_into().unwrap()) as usize;
    if len > MAX_FRAME_SIZE {
        return Err("Discord IPC frame too large".into());
    }
    let mut body = vec![0; len];
    reader
        .read_exact(&mut body)
        .await
        .map_err(|e| e.to_string())?;
    Ok(Frame { opcode, body })
}
fn build_activity_payload(state: Option<&RpcState>, elapsed: Duration) -> Value {
    let mut activity = json!({ "type": ACTIVITY_LISTENING });
    let translate_ru = state.map(|s| s.translate_ru).unwrap_or(false);
    match state.and_then(|s| s.track.as_ref()) {
        None => {
            activity["details"] = json!("Yoxium");
            activity["state"] = json!(if translate_ru {
                "В меню"
            } else {
                "In the menu"
            });
            activity["assets"] = json!({ "large_image": "yoxium", "large_text": "Yoxium" });
        }
        Some(track) => {
            // Track title in details so Discord member list displays "{title}" directly
            activity["details"] = json!(discord_text(&track.title));

            // Build state line: Artist • Context • Paused
            let mut state_parts = vec![track.artist.clone()];
            if !track.playing {
                state_parts.insert(
                    0,
                    if translate_ru {
                        "Пауза".into()
                    } else {
                        "Paused".into()
                    },
                );
            }
            if track.is_wave {
                state_parts.push(if translate_ru {
                    "В волне".into()
                } else {
                    "On Wave".into()
                });
            } else if let Some(ref ctx) = track.context {
                let trimmed = ctx.trim();
                if !trimmed.is_empty() {
                    let ctx_label = if translate_ru {
                        format!("Плейлист: {}", trimmed)
                    } else {
                        format!("On {}", trimmed)
                    };
                    state_parts.push(ctx_label);
                }
            }
            activity["state"] = json!(discord_text(&state_parts.join(" • ")));

            let image = track
                .cover
                .as_deref()
                .filter(|url| {
                    (url.starts_with("https://") || url.starts_with("http://")) && url.len() <= 256
                })
                .unwrap_or("music");
            let mut assets =
                json!({ "large_image": image, "large_text": discord_text(&track.title) });
            if !track.playing {
                assets["small_image"] = json!("yoxium");
                assets["small_text"] = json!(if translate_ru { "Пауза" } else { "Paused" });
            } else if track.is_wave {
                assets["small_image"] = json!("yoxium");
                assets["small_text"] = json!(if translate_ru {
                    "Моя волна"
                } else {
                    "My Wave"
                });
            }
            activity["assets"] = assets;

            // SET_ACTIVITY replaces the activity. Omit timestamps when paused: Discord rejects timestamps:null.
            if track.playing && track.duration_sec.is_finite() && track.duration_sec > 0.0 {
                let now_ms = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as f64;
                let position = if track.position_sec.is_finite() {
                    track.position_sec.max(0.0)
                } else {
                    0.0
                };
                let position = (position + elapsed.as_secs_f64()).min(track.duration_sec);
                let start_ms = now_ms - (position * 1000.0);
                let end_ms = start_ms + (track.duration_sec * 1000.0);
                let start = (start_ms / 1000.0).round() as i64;
                let end = (end_ms / 1000.0).round() as i64;
                activity["timestamps"] = json!({ "start": start, "end": end });
            }
        }
    }
    let nonce = format!(
        "{:x}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    );
    json!({
        "cmd": "SET_ACTIVITY",
        "args": { "pid": std::process::id(), "activity": activity },
        "nonce": nonce,
    })
}

fn discord_text(text: &str) -> String {
    let text: String = text.trim().chars().take(128).collect();
    if text.is_empty() {
        "Yoxium".into()
    } else if text.chars().count() < 2 {
        format!("{text} •")
    } else {
        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::RpcTrack;
    use tokio::io::DuplexStream;

    const TEST_TIMING: Timing = Timing {
        response_timeout: Duration::from_millis(150),
        min_update_interval: Duration::from_millis(5),
        heartbeat: Duration::from_secs(30),
    };

    fn state(title: &str, playing: bool) -> RpcState {
        RpcState {
            translate_ru: false,
            track: Some(RpcTrack {
                title: title.into(),
                artist: "Artist".into(),
                cover: None,
                duration_sec: 240.0,
                position_sec: 40.0,
                playing,
                is_wave: false,
                context: Some("Playlist".into()),
            }),
        }
    }

    fn mailbox(title: &str, playing: bool) -> (watch::Sender<Snapshot>, watch::Receiver<Snapshot>) {
        watch::channel(Snapshot {
            state: Some(state(title, playing)),
            received_at: Instant::now(),
            enabled: true,
        })
    }

    fn update(tx: &watch::Sender<Snapshot>, title: &str, playing: bool) {
        tx.send_modify(|latest| {
            latest.state = Some(state(title, playing));
            latest.received_at = Instant::now();
        });
    }

    async fn receive<S: AsyncRead + Unpin>(server: &mut S) -> Value {
        let frame = tokio::time::timeout(Duration::from_secs(2), read_frame(server))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(frame.opcode, 1);
        serde_json::from_slice(&frame.body).unwrap()
    }

    async fn acknowledge<S: AsyncWrite + Unpin>(server: &mut S, payload: &Value) {
        write_json(
            server,
            1,
            &json!({"cmd": "SET_ACTIVITY", "nonce": payload["nonce"], "data": {}}),
            Duration::from_secs(1),
        )
        .await
        .unwrap();
    }

    async fn session(
        rx: watch::Receiver<Snapshot>,
    ) -> (DuplexStream, tokio::task::JoinHandle<Result<(), String>>) {
        let (client, mut server) = tokio::io::duplex(16384);
        let task =
            tokio::spawn(async move { run_connection(client, &mut rx.clone(), TEST_TIMING).await });
        let handshake = read_frame(&mut server).await.unwrap();
        assert_eq!(handshake.opcode, 0);
        write_json(
            &mut server,
            1,
            &json!({"evt":"READY"}),
            Duration::from_secs(1),
        )
        .await
        .unwrap();
        (server, task)
    }

    #[tokio::test]
    async fn pause_resume_and_track_change_replace_presence() {
        let (tx, rx) = mailbox("First", true);
        let (mut server, task) = session(rx).await;
        let first = receive(&mut server).await;
        assert_eq!(first["args"]["activity"]["type"], 2);
        assert!(first["args"]["activity"]["timestamps"].is_object());
        acknowledge(&mut server, &first).await;
        update(&tx, "First", false);
        let paused = receive(&mut server).await;
        assert!(paused["args"]["activity"]["state"]
            .as_str()
            .unwrap()
            .contains("Paused"));
        assert!(paused["args"]["activity"].get("timestamps").is_none());
        acknowledge(&mut server, &paused).await;
        update(&tx, "Second", true);
        let second = receive(&mut server).await;
        assert_eq!(second["args"]["activity"]["details"], "Second");
        assert!(!second["args"]["activity"]["state"]
            .as_str()
            .unwrap()
            .contains("Paused"));
        assert!(second["args"]["activity"]["timestamps"].is_object());
        drop(tx);
        assert!(task.await.unwrap().is_ok());
    }

    #[tokio::test]
    async fn delayed_ack_coalesces_old_tracks_and_false_pause() {
        let (tx, rx) = mailbox("First", true);
        let (mut server, task) = session(rx).await;
        let first = receive(&mut server).await;
        for i in 0..100 {
            update(&tx, &format!("Old {i}"), i % 2 == 0);
        }
        update(&tx, "Newest", true);
        acknowledge(&mut server, &first).await;
        let latest = receive(&mut server).await;
        assert_eq!(latest["args"]["activity"]["details"], "Newest");
        assert!(!latest["args"]["activity"]["state"]
            .as_str()
            .unwrap()
            .contains("Paused"));
        drop(tx);
        task.await.unwrap().unwrap();
    }

    #[tokio::test]
    async fn fragmented_ping_during_updates_does_not_corrupt_frames() {
        let (tx, rx) = mailbox("First", true);
        let (mut server, task) = session(rx).await;
        let first = receive(&mut server).await;
        // An opaque ping is deliberately fragmented while the player changes.
        server.write_all(&3u32.to_le_bytes()).await.unwrap();
        update(&tx, "After ping", false);
        tokio::time::sleep(Duration::from_millis(10)).await;
        server.write_all(&3u32.to_le_bytes()).await.unwrap();
        server.write_all(b"xyz").await.unwrap();
        let pong = read_frame(&mut server).await.unwrap();
        assert_eq!(pong.opcode, 4);
        assert_eq!(pong.body, b"xyz");
        acknowledge(&mut server, &first).await;
        let latest = receive(&mut server).await;
        assert_eq!(latest["args"]["activity"]["details"], "After ping");
        assert!(latest["args"]["activity"].get("timestamps").is_none());
        drop(tx);
        task.await.unwrap().unwrap();
    }

    #[tokio::test]
    async fn unresponsive_discord_times_out_and_reconnect_sends_latest() {
        let (tx, rx) = mailbox("Old", false);
        let (mut server, task) = session(rx.clone()).await;
        let _ = receive(&mut server).await;
        update(&tx, "Current", true);
        assert!(task.await.unwrap().unwrap_err().contains("timeout"));
        let (mut server, task) = session(rx).await;
        let latest = receive(&mut server).await;
        assert_eq!(latest["args"]["activity"]["details"], "Current");
        assert!(latest["args"]["activity"]["timestamps"].is_object());
        drop(tx);
        task.await.unwrap().unwrap();
    }

    #[tokio::test]
    async fn disabling_clears_presence_and_enabling_uses_new_snapshot() {
        let (tx, rx) = mailbox("Old", true);
        let (mut server, task) = session(rx.clone()).await;
        let _ = receive(&mut server).await;
        tx.send_modify(|s| s.enabled = false);
        assert!(receive(&mut server).await["args"]["activity"].is_null());
        task.await.unwrap().unwrap();
        update(&tx, "While disabled", false);
        tx.send_modify(|s| s.enabled = true);
        let (mut server, task) = session(rx).await;
        let latest = receive(&mut server).await;
        assert_eq!(latest["args"]["activity"]["details"], "While disabled");
        assert!(latest["args"]["activity"].get("timestamps").is_none());
        drop(tx);
        task.await.unwrap().unwrap();
    }

    #[tokio::test]
    async fn update_cover_if_matching_replaces_presence_image() {
        let (tx, _rx) = mailbox("Local Song", true);
        let handle = RpcHandle { tx };
        handle.update_cover_if_matching("Artist", "Local Song", "https://iili.io/test.webp");
        let latest = handle.tx.borrow().state.clone().unwrap();
        assert_eq!(
            latest.track.unwrap().cover,
            Some("https://iili.io/test.webp".into())
        );

        // Non-matching artist/title does not overwrite
        handle.update_cover_if_matching("Other", "Local Song", "https://iili.io/wrong.webp");
        let latest2 = handle.tx.borrow().state.clone().unwrap();
        assert_eq!(
            latest2.track.unwrap().cover,
            Some("https://iili.io/test.webp".into())
        );
    }

    #[tokio::test]
    async fn mismatched_nonce_does_not_acknowledge_activity() {
        let (tx, rx) = mailbox("Track", true);
        let (mut server, task) = session(rx).await;
        let _ = receive(&mut server).await;
        acknowledge(&mut server, &json!({"nonce":"unrelated"})).await;
        assert!(task.await.unwrap().unwrap_err().contains("timeout"));
        drop(tx);
    }

    #[tokio::test]
    async fn ipc_error_and_close_trigger_reconnect() {
        for opcode in [1, 2] {
            let (tx, rx) = mailbox("Track", true);
            let (mut server, task) = session(rx).await;
            let payload = receive(&mut server).await;
            write_json(
                &mut server,
                opcode,
                &json!({"evt":"ERROR", "nonce":payload["nonce"], "data":{"code":4000}}),
                Duration::from_secs(1),
            )
            .await
            .unwrap();
            assert!(task.await.unwrap().is_err());
            drop(tx);
        }
    }

    #[tokio::test]
    async fn handshake_timeout_and_shutdown_are_bounded() {
        let (tx, mut rx) = mailbox("Track", true);
        let (client, _server) = tokio::io::duplex(1024);
        assert!(run_connection(client, &mut rx, TEST_TIMING)
            .await
            .unwrap_err()
            .contains("timeout"));
        let (client, mut server) = tokio::io::duplex(1024);
        let task = tokio::spawn(async move { run_connection(client, &mut rx, TEST_TIMING).await });
        read_frame(&mut server).await.unwrap();
        drop(tx);
        tokio::time::timeout(Duration::from_millis(50), task)
            .await
            .unwrap()
            .unwrap()
            .unwrap();
    }

    #[tokio::test]
    async fn oversized_frames_are_rejected_before_allocation() {
        let (mut client, mut server) = tokio::io::duplex(64);
        client.write_all(&1u32.to_le_bytes()).await.unwrap();
        client.write_all(&u32::MAX.to_le_bytes()).await.unwrap();
        assert!(read_frame(&mut server)
            .await
            .unwrap_err()
            .contains("too large"));
    }

    #[test]
    fn paused_wave_long_metadata_and_local_cover_remain_valid() {
        let mut s = state(&"Ж".repeat(200), false);
        s.translate_ru = true;
        let track = s.track.as_mut().unwrap();
        track.artist = "A".repeat(200);
        track.is_wave = true;
        track.cover = Some("asset://localhost/private.jpg".into());
        let payload = build_activity_payload(Some(&s), Duration::from_secs(50));
        let activity = &payload["args"]["activity"];
        assert!(activity["state"].as_str().unwrap().starts_with("Пауза"));
        assert!(activity["details"].as_str().unwrap().chars().count() <= 128);
        assert!(activity["state"].as_str().unwrap().chars().count() <= 128);
        assert_eq!(activity["assets"]["large_image"], "music");
        assert_eq!(activity["assets"]["small_text"], "Пауза");
        assert!(activity.get("timestamps").is_none());
    }

    #[test]
    fn timestamps_account_for_time_while_disconnected() {
        let s = state("Track", true);
        let a = build_activity_payload(Some(&s), Duration::ZERO);
        let b = build_activity_payload(Some(&s), Duration::from_secs(20));
        let start = |v: &Value| {
            v["args"]["activity"]["timestamps"]["start"]
                .as_i64()
                .unwrap()
        };
        assert!((start(&a) - start(&b) - 20).abs() <= 1);
        assert!(
            build_activity_payload(None, Duration::ZERO)["args"]["activity"]
                .get("timestamps")
                .is_none()
        );
    }
    async fn native_exchange<C, S>(client: C, mut server: S)
    where
        C: AsyncRead + AsyncWrite + Unpin + Send + 'static,
        S: AsyncRead + AsyncWrite + Unpin,
    {
        let (tx, mut rx) = mailbox("Native first", true);
        let timing = Timing {
            response_timeout: Duration::from_secs(1),
            ..TEST_TIMING
        };
        let task = tokio::spawn(async move { run_connection(client, &mut rx, timing).await });
        assert_eq!(read_frame(&mut server).await.unwrap().opcode, 0);
        write_json(
            &mut server,
            1,
            &json!({"evt":"READY"}),
            Duration::from_secs(1),
        )
        .await
        .unwrap();
        let first = receive(&mut server).await;
        acknowledge(&mut server, &first).await;
        update(&tx, "Native paused", false);
        let paused = receive(&mut server).await;
        assert!(paused["args"]["activity"].get("timestamps").is_none());
        acknowledge(&mut server, &paused).await;
        update(&tx, "Native resumed", true);
        let resumed = receive(&mut server).await;
        assert_eq!(resumed["args"]["activity"]["details"], "Native resumed");
        // A real socket/pipe peer that stops answering must never freeze RPC.
        assert!(task.await.unwrap().unwrap_err().contains("timeout"));
        drop(tx);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn native_unix_socket_handles_pause_resume_and_stalled_reply() {
        let (client, server) = tokio::net::UnixStream::pair().unwrap();
        native_exchange(client, server).await;
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn native_windows_pipe_handles_pause_resume_and_stalled_reply() {
        use tokio::net::windows::named_pipe::{ClientOptions, ServerOptions};
        let name = format!(r"\\.\pipe\yoxium-rpc-test-{}", std::process::id());
        let server = ServerOptions::new()
            .first_pipe_instance(true)
            .create(&name)
            .unwrap();
        let client = ClientOptions::new().open(&name).unwrap();
        server.connect().await.unwrap();
        native_exchange(client, server).await;
    }

    #[tokio::test]
    #[ignore = "requires running Discord; temporarily sets and clears this test process's presence"]
    async fn live_discord_accepts_play_pause_resume_and_new_track() {
        let mut stream = connect(0).await.unwrap();
        let timeout = Duration::from_secs(5);
        write_json(
            &mut stream,
            0,
            &json!({"v":1,"client_id":DISCORD_APP_ID}),
            timeout,
        )
        .await
        .unwrap();
        let result: Result<(), String> = async {
            let ready = tokio::time::timeout(timeout, read_frame(&mut stream))
                .await
                .map_err(|e| e.to_string())??;
            let ready: Value = serde_json::from_slice(&ready.body).map_err(|e| e.to_string())?;
            if ready["evt"] != "READY" {
                return Err("Discord did not become ready".into());
            }
            for (title, playing) in [
                ("RPC verification A", true),
                ("RPC verification A", false),
                ("RPC verification A", true),
                ("RPC verification B", true),
            ] {
                let payload = build_activity_payload(Some(&state(title, playing)), Duration::ZERO);
                write_json(&mut stream, 1, &payload, timeout).await?;
                loop {
                    let frame = tokio::time::timeout(timeout, read_frame(&mut stream))
                        .await
                        .map_err(|e| e.to_string())??;
                    if frame.opcode == 3 {
                        write_frame(&mut stream, 4, &frame.body, timeout).await?;
                        continue;
                    }
                    let reply: Value =
                        serde_json::from_slice(&frame.body).map_err(|e| e.to_string())?;
                    if reply["nonce"] != payload["nonce"] {
                        continue;
                    }
                    if reply["evt"] == "ERROR" {
                        return Err(format!("Discord rejection: {}", reply["data"]));
                    }
                    if reply["data"]["details"] != payload["args"]["activity"]["details"]
                        || reply["data"]["state"] != payload["args"]["activity"]["state"]
                    {
                        return Err("Discord acknowledged different track/state".into());
                    }
                    if !playing
                        && reply["data"]
                            .get("timestamps")
                            .is_some_and(|v| !v.is_null())
                    {
                        return Err("Discord kept paused timestamps".into());
                    }
                    break;
                }
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
            Ok(())
        }
        .await;
        // Clear the test's activity even when an assertion above fails.
        let _ = write_json(&mut stream, 1, &json!({"cmd":"SET_ACTIVITY","args":{"pid":std::process::id(),"activity":null},"nonce":"test-cleanup"}), timeout).await;
        assert!(result.is_ok(), "{}", result.unwrap_err());
    }
}

#[cfg(test)]
mod endpoint_tests {
    #[test]
    fn rotates_all_endpoints_without_starving_higher_numbers() {
        assert_eq!(super::endpoint_order(8).collect::<Vec<_>>(), vec![8,9,0,1,2,3,4,5,6,7]);
    }
}
