import { useConfig } from "./config";
import { inTauri, ipc } from "./ipc";
import { currentTrack, usePlayer } from "./player";

export interface RpcState {
  track: {
    title: string;
    artist: string;
    cover: string | null;
    durationSec: number;
    positionSec: number;
    playing: boolean;
    isWave?: boolean;
    context?: string | null;
  } | null;
  translateRu?: boolean;
}

// The mini-player has a separate store; only the main window owns playback.
const ownsRpc = () => inTauri && !window.location.hash.includes("/mini-player");
let pending = false;
let sending = false;
let retry: ReturnType<typeof setTimeout> | undefined;

function snapshot(): RpcState {
  const s = usePlayer.getState();
  const track = currentTrack(s);
  return {
    track: track ? {
      title: track.title,
      artist: track.artist,
      cover: track.cover ?? null,
      durationSec: s.duration || track.durationMs / 1000,
      positionSec: s.position,
      playing: s.playing && !s.loading,
      isWave: Boolean(s.wave),
      context: s.wave ? null : (s.context ?? null),
    } : null,
    translateRu: Boolean(useConfig.getState().config.discordRpcTranslate),
  };
}

/** One ordered IPC writer. Intermediate states collapse into the latest snapshot. */
export function syncRpc(): void {
  if (!ownsRpc()) return;
  pending = true;
  if (sending) return;
  sending = true;
  queueMicrotask(async () => {
    try {
      while (pending) {
        pending = false;
        // Keep the snapshot fresh while disabled, so enabling cannot revive an old track.
        await ipc("rpc_update", { rpcState: snapshot() });
      }
    } catch {
      if (!retry) retry = setTimeout(() => { retry = undefined; syncRpc(); }, 1000);
    } finally {
      sending = false;
    }
  });
}

let started = false;
export function startRpcSync(): void {
  if (started || !ownsRpc()) return;
  started = true;
  let lastKey = "";
  let lastPosition = 0;
  let lastAt = 0;
  let lastPlaying = false;

  const report = (force = false) => {
    const s = usePlayer.getState();
    const track = currentTrack(s);
    const payload = snapshot();
    const playing = payload.track?.playing ?? false;
    const position = payload.track?.positionSec ?? 0;
    const now = Date.now();
    const cfg = useConfig.getState().config;
    const coverKey = payload.track?.cover
      ? (payload.track.cover.startsWith("data:") ? payload.track.cover.slice(0, 48) : payload.track.cover)
      : null;
    const key = JSON.stringify([
      track?.provider, track?.id,
      payload.track ? { ...payload.track, cover: coverKey, positionSec: 0 } : null,
      payload.translateRu,
      cfg.discordRpcEnabled,
      cfg.discordRpcLocalCovers,
    ]);
    const expected = lastPosition + (lastPlaying ? (now - lastAt) / 1000 : 0);
    if (force || key !== lastKey || Math.abs(position - expected) > 1) {
      lastKey = key;
      lastPosition = position;
      lastPlaying = playing;
      lastAt = now;
      syncRpc();
    }
  };

  usePlayer.subscribe(() => report());
  useConfig.subscribe(() => report());
  // Recover from a missed IPC call and keep the backend's position current.
  setInterval(() => report(true), 15000);
  report(true);
}
