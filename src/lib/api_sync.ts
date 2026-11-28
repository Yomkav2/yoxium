import { listen } from "@tauri-apps/api/event";
import { inTauri, ipc } from "./ipc";
import { getLyricsForTrack } from "./lyrics";
import { currentTrack, usePlayer } from "./player";
import { useLikes } from "./likes";
import i18n from "../i18n";
import type { LyricLine } from "./types";

let started = false;
let lastTrackId = "";
let lastPlaying = false;
let lastIsWave = false;
let lastPos = 0;
let lastSentTime = 0;
let currentLyricsLines: LyricLine[] = [];
let currentLyricsSynced = false;
const pendingLikes = new Set<string>();

/** A delayed click from Roblox must only affect the track the user saw. */
export async function applyRobloxLike(action: { trackId: string; liked: boolean }): Promise<void> {
  const track = currentTrack(usePlayer.getState());
  const likes = useLikes.getState();
  if (!track || !likes.loaded || `${track.provider}:${track.id}` !== action.trackId || pendingLikes.has(action.trackId) || likes.isLiked(track) === action.liked) return;
  pendingLikes.add(action.trackId);
  try { await likes.toggle(track); }
  finally { pendingLikes.delete(action.trackId); syncPlaybackApi(); }
}

const pendingDislikes = new Set<string>();
export async function applyGameDislike(action: { trackId: string }): Promise<void> {
  const state = usePlayer.getState();
  const track = currentTrack(state);
  if (!state.wave || !track || `${track.provider}:${track.id}` !== action.trackId || pendingDislikes.has(action.trackId)) return;
  pendingDislikes.add(action.trackId);
  try { await state.dislikeCurrent("track"); }
  finally { pendingDislikes.delete(action.trackId); syncPlaybackApi(); }
}

/** Pushes the current player state and lyrics lines to the local API server thread. */
export function syncPlaybackApi(): void {
  if (!inTauri) return;
  const s = usePlayer.getState();
  const track = currentTrack(s);

  void ipc("api_sync_playback", {
    state: {
      playing: s.playing,
      trackId: track ? `${track.provider}:${track.id}` : null,
      isWave: Boolean(track && s.wave),
      waveLabel: i18n.t("home.myWave"),
      liked: Boolean(track && useLikes.getState().isLiked(track)),
      canLike: Boolean(track && useLikes.getState().loaded),
      title: track?.title ?? null,
      artist: track?.artist ?? null,
      album: track?.album ?? null,
      cover: track?.cover ?? null,
      duration: track ? track.durationMs / 1000 : 0,
      position: Math.max(0, s.position),
      synced: currentLyricsSynced,
      lines: currentLyricsLines,
    },
  }).catch(() => {});
}

/**
 * Starts real-time playback synchronization with the local API server (127.0.0.1:4545).
 * Subscribes to player events: track changes, play/pause, seeks, and periodic heartbeat.
 */
export function startApiSync(): void {
  if (started || !inTauri || window.location.hash.includes("/mini-player")) return;
  started = true;

  void listen<{ trackId: string; liked: boolean }>("player_like", (event) => {
    void applyRobloxLike(event.payload).catch(() => {});
  });
  void listen<{ trackId: string }>("player_dislike", (event) => { void applyGameDislike(event.payload).catch(() => {}); });
  useLikes.subscribe(syncPlaybackApi);
  i18n.on("languageChanged", syncPlaybackApi);

  void listen<string>("player_action", (ev) => {
    const p = usePlayer.getState();
    if (ev.payload === "toggle") {
      p.toggle();
    } else if (ev.payload === "next") {
      p.next();
    } else if (ev.payload === "prev") {
      p.prev();
    }
  });

  const sync = (s: ReturnType<typeof usePlayer.getState>) => {
    const track = currentTrack(s);
    const trackId = track ? `${track.provider}:${track.id}` : "";
    const playing = s.playing;
    const isWave = Boolean(track && s.wave);
    const pos = Math.max(0, s.position);
    const now = Date.now();

    const trackChanged = trackId !== lastTrackId;
    const playStateChanged = playing !== lastPlaying;
    const waveChanged = isWave !== lastIsWave;
    // Seek detection: deviated by > 1.2s from predicted playback position
    const expectedPos = lastPlaying ? lastPos + (now - lastSentTime) / 1000 : lastPos;
    const seeked = Math.abs(pos - expectedPos) > 1.2;
    // Periodic heartbeat every 2.5s for time drift correction
    const periodic = now - lastSentTime > 2500;

    if (trackChanged) {
      lastTrackId = trackId;
      lastPlaying = playing;
      lastIsWave = isWave;
      lastPos = pos;
      lastSentTime = now;
      currentLyricsLines = [];
      currentLyricsSynced = false;

      // Immediately sync state so old track's line is cleared
      syncPlaybackApi();

      if (track) {
        getLyricsForTrack(track).then((lyrics) => {
          // Verify that player is still on the same track
          const current = currentTrack(usePlayer.getState());
          if (current && current.id === track.id && current.provider === track.provider) {
            currentLyricsLines = lyrics?.synced ? lyrics.lines.filter((line) => Number.isFinite(line.time) && line.time >= 0) : [];
            currentLyricsSynced = currentLyricsLines.length > 0;
            syncPlaybackApi();
          }
        }).catch(() => {});
      }
    } else if (playStateChanged || waveChanged || seeked || periodic) {
      lastPlaying = playing;
      lastIsWave = isWave;
      lastPos = pos;
      lastSentTime = now;
      syncPlaybackApi();
    }
  };
  usePlayer.subscribe(sync);
  sync(usePlayer.getState());
  // Keep the server fresh even when a paused track produces no store events.
  setInterval(syncPlaybackApi, 2500);
}
