import { AndroidAudio, isAndroid } from "./androidAudio";
import { localMetadata, saveLocalMetadata } from "./localTrackMetadata";
import { create } from "zustand";
import { inTauri, ipc } from "./ipc";
import { useConfig } from "./config";
import { useRecent } from "./recent";
import { useLikes } from "./likes";
import { getSyncChannel, type MiniPlayerSyncMessage } from "./broadcast";
import type { RotorBatch, Track } from "./types";

export type LoopMode = "off" | "all" | "one";

export interface WaveSession {
  sessionId: string;
  batchId: string;
  fetching: boolean;
  seeds?: string[];
  trackKeys?: string[];
}

interface PlayerState {
  queue: Track[];
  /** Queue indexes in play order (shuffle-aware). */
  order: number[];
  /** Position within `order`. */
  orderPos: number;
  playing: boolean;
  loading: boolean;
  error: string | null;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  loop: LoopMode;
  shuffle: boolean;
  zen: boolean;
  wave: WaveSession | null;
  waveHistory: Track[];
  /** Play source label for listening stats ("My Wave", playlist title, ...). */
  context: string | null;
  sleepTimerEndsAt: number | null;
  sleepAtTrackEnd: boolean;

  playQueue: (tracks: Track[], startIndex?: number, context?: string | null) => void;
  playTrack: (track: Track) => void;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (orderIndex: number) => void;
  clearQueue: () => void;
  reorderQueue: (newOrder: number[]) => void;
  setSleepTimer: (minutes: number | "track" | null) => void;
  playQueueIndex: (indexInOrder: number) => void;
  startWave: (seeds?: string[]) => Promise<void>;
  dislikeCurrent: (kind: "track" | "artist") => Promise<void>;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  setVolume: (v: number) => void;
  applyStoredAudio: (volume: number, muted: boolean) => void;
  toggleMute: () => void;
  cycleLoop: () => void;
  toggleShuffle: () => void;
  setZen: (v: boolean) => void;
  setElapsed: (position: number, duration: number) => void;
  restoreSession: () => void;
}

const audio = (isAndroid ? new AndroidAudio() : new Audio()) as HTMLAudioElement;
audio.preload = "auto";
// Needed so WebAudio (visualizer) can read stream data; the local media
// server answers with Access-Control-Allow-Origin: *.
audio.crossOrigin = "anonymous";

function buildOrder(len: number, shuffle: boolean, first: number): number[] {
  const identity = Array.from({ length: len }, (_, i) => i);
  if (!shuffle || len <= 1) return identity;
  const rest = identity.filter((i) => i !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [first, ...rest];
}

const PLAYER_SESSION_KEY = "yoxium_player_session_v1";
const MAX_SAVED_TRACKS = 250;
let sessionRestored = false;
let sessionSaveTimer: ReturnType<typeof setTimeout> | null = null;
const ownsPlayerSession = typeof window !== "undefined" && !(window.location?.hash ?? "").includes("/mini-player");

function isStoredTrack(value: unknown): value is Track {
  if (!value || typeof value !== "object") return false;
  const track = value as Partial<Track>;
  return typeof track.id === "string" && typeof track.title === "string"
    && typeof track.artist === "string" && Number.isFinite(track.durationMs)
    && ["soundcloud", "yandex", "spotify", "deezer", "ytmusic", "vk", "local"].includes(track.provider ?? "")
    && track.streamRef != null;
}

function savePlayerSession() {
  if (!ownsPlayerSession || !sessionRestored) return;
  try {
    const state = usePlayer.getState();
    if (state.orderPos < 0 || !currentTrack(state)) {
      localStorage.removeItem(PLAYER_SESSION_KEY);
      return;
    }
    const start = Math.max(0, Math.min(state.orderPos - 50, state.order.length - MAX_SAVED_TRACKS));
    const tracks = state.order.slice(start, start + MAX_SAVED_TRACKS).map((index) => state.queue[index]);
    if (!tracks.every(isStoredTrack)) return;
    localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify({
      tracks,
      orderPos: state.orderPos - start,
      position: state.position,
      loop: state.loop,
      shuffle: state.shuffle,
      context: state.context,
    }));
  } catch {
    // Browsers can deny storage or run out of quota; playback must keep working.
  }
}

function schedulePlayerSessionSave() {
  if (!ownsPlayerSession || !sessionRestored || sessionSaveTimer) return;
  sessionSaveTimer = setTimeout(() => {
    sessionSaveTimer = null;
    savePlayerSession();
  }, 1000);
}

function syncAndroidMediaNotification(track: Track | null, isPlaying: boolean) {
  if (!inTauri || isAndroid) return;
  if (!track) {
    void ipc("clear_media_notification").catch(() => {});
    return;
  }
  const s = usePlayer.getState();
  void ipc("update_media_notification", {
    title: track.title,
    artist: track.artist || "Unknown Artist",
    coverUrl: track.cover ?? null,
    durationMs: track.durationMs || s.duration * 1000 || 0,
    positionMs: s.position * 1000,
    isPlaying,
  }).catch(() => {});
}

function mediaSession(track: Track) {
  if (isAndroid) { (audio as unknown as AndroidAudio).metadata(track, useLikes.getState().isLiked(track)); return; }
  syncAndroidMediaNotification(track, true);
  if (!("mediaSession" in navigator)) return;
  try {    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album ?? "Yoxium",
      artwork: track.cover
        ? [{ src: track.cover, sizes: "400x400", type: "image/jpeg" }]
        : [],
    });
    navigator.mediaSession.setActionHandler("play", () =>
      usePlayer.getState().toggle(),
    );
    navigator.mediaSession.setActionHandler("pause", () =>
      usePlayer.getState().toggle(),
    );
    navigator.mediaSession.setActionHandler("previoustrack", () =>
      usePlayer.getState().prev(),
    );
    navigator.mediaSession.setActionHandler("nexttrack", () =>
      usePlayer.getState().next(),
    );
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      if (details.seekTime != null) usePlayer.getState().seek(details.seekTime);
    });
  } catch {
    // MediaSession is best-effort.
  }
}

// ── Volume fades ──────────────────────────────────────────────────────

let fadeRaf = 0;
let fadeToken = 0;
let endFading = false;
let pauseFadePending = false;

// ── WebAudio analyser, equalizer & output gain ──────────────────────────

let audioCtx: AudioContext | null = null;
let analyserNode: AnalyserNode | null = null;
let gainNode: GainNode | null = null;
let streamGateNode: GainNode | null = null;
let eqFilters: BiquadFilterNode[] = [];

// 3D Spatial Audio nodes
let spatialBassNode: BiquadFilterNode | null = null;
let spatialPunchNode: BiquadFilterNode | null = null;
let spatialAirNode: BiquadFilterNode | null = null;
let spatialCompressorNode: DynamicsCompressorNode | null = null;
let spatialSplitter: ChannelSplitterNode | null = null;
let spatialDirectL: GainNode | null = null;
let spatialDirectR: GainNode | null = null;
let spatialDelayLtoR: DelayNode | null = null;
let spatialDelayRtoL: DelayNode | null = null;
let spatialPinnaL: BiquadFilterNode | null = null;
let spatialPinnaR: BiquadFilterNode | null = null;
let spatialCrossGainLtoR: GainNode | null = null;
let spatialCrossGainRtoL: GainNode | null = null;
let spatialPreOutL: GainNode | null = null;
let spatialPreOutR: GainNode | null = null;

// Channel routing nodes (Both / Left / Right)
let channelGainLL: GainNode | null = null;
let channelGainRR: GainNode | null = null;
let channelGainRL: GainNode | null = null;
let channelGainLR: GainNode | null = null;
let channelFinalL: GainNode | null = null;
let channelFinalR: GainNode | null = null;
let channelMerger: ChannelMergerNode | null = null;

export const EQ_FREQUENCIES = [60, 250, 1000, 4000, 12000];
export const EQ_PRESETS: Record<string, number[]> = {
  flat: [0, 0, 0, 0, 0],
  bass: [6, 4, 0, -1, -2],
  vocal: [-2, 1.5, 4.5, 2.5, 0],
  rock: [4.5, 2, -1, 2.5, 4],
  electronic: [5.5, 3, 0, 2, 4.5],
  classical: [3.5, 1.5, 0, 1.5, 3.5],
  pop: [-1, 2, 3.5, 3, -1],
};

export function applyEqualizerSettings(enabled = false, bands: number[] = [0, 0, 0, 0, 0]) {
  if (!audioCtx || eqFilters.length === 0) {
    ensureAnalyser();
  }
  if (!audioCtx || eqFilters.length === 0) return;
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  try {
    const curTime = audioCtx.currentTime;
    for (let i = 0; i < eqFilters.length; i++) {
      const targetGain = enabled ? (bands[i] ?? 0) : 0;
      try {
        eqFilters[i].gain.cancelScheduledValues(curTime);
        if (audioCtx.state === "running") {
          eqFilters[i].gain.setValueAtTime(targetGain, curTime);
        } else {
          eqFilters[i].gain.value = targetGain;
        }
      } catch {
        eqFilters[i].gain.value = targetGain;
      }
    }
  } catch {}
}

export function applyChannelMode(mode: "both" | "left" | "right" = "both") {
  if (!audioCtx || !channelGainLL) {
    ensureAnalyser();
  }
  if (!audioCtx || !channelGainLL || !channelGainRR || !channelGainRL || !channelGainLR) return;
  try {
    const curTime = audioCtx.currentTime;
    let targetLL = 1.0;
    let targetRR = 1.0;
    let targetRL = 0.0;
    let targetLR = 0.0;

    if (mode === "left") {
      targetLL = 1.0;
      targetRL = 0.7; // fold right into left so no musical content is lost
      targetRR = 0.0;
      targetLR = 0.0;
    } else if (mode === "right") {
      targetRR = 1.0;
      targetLR = 0.7; // fold left into right so no musical content is lost
      targetLL = 0.0;
      targetRL = 0.0;
    } else {
      // "both"
      targetLL = 1.0;
      targetRR = 1.0;
      targetRL = 0.0;
      targetLR = 0.0;
    }

    const setGain = (node: GainNode, val: number) => {
      try {
        node.gain.cancelScheduledValues(curTime);
        if (audioCtx && audioCtx.state === "running") {
          node.gain.setTargetAtTime(val, curTime, 0.02);
        } else {
          node.gain.value = val;
        }
      } catch {
        node.gain.value = val;
      }
    };

    setGain(channelGainLL, targetLL);
    setGain(channelGainRR, targetRR);
    setGain(channelGainRL, targetRL);
    setGain(channelGainLR, targetLR);
  } catch {}
}

export function applySpatialAudio(enabled = false, width = 0.7, bass = 0.6) {
  if (!audioCtx || !spatialBassNode) {
    ensureAnalyser();
  }
  if (
    !audioCtx ||
    !spatialBassNode ||
    !spatialPunchNode ||
    !spatialAirNode ||
    !spatialCrossGainLtoR ||
    !spatialCrossGainRtoL ||
    !spatialDelayLtoR ||
    !spatialDelayRtoL
  )
    return;

  try {
    const curTime = audioCtx.currentTime;
    const clampedWidth = Math.max(0, Math.min(1, width));
    const clampedBass = Math.max(0, Math.min(1, bass));

    const targetBass = enabled ? clampedBass * 5.5 : 0;
    const targetPunch = enabled ? clampedBass * 3.0 : 0;
    const targetAir = enabled ? clampedWidth * 2.5 : 0;
    const targetCross = enabled ? 0.2 + clampedWidth * 0.25 : 0;
    const targetDelay = enabled ? 0.007 + clampedWidth * 0.005 : 0.007;

    const setParam = (param: AudioParam, val: number) => {
      try {
        param.cancelScheduledValues(curTime);
        if (audioCtx && audioCtx.state === "running") {
          param.setTargetAtTime(val, curTime, 0.02);
        } else {
          param.value = val;
        }
      } catch {
        param.value = val;
      }
    };

    setParam(spatialBassNode.gain, targetBass);
    setParam(spatialPunchNode.gain, targetPunch);
    setParam(spatialAirNode.gain, targetAir);
    setParam(spatialCrossGainLtoR.gain, targetCross);
    setParam(spatialCrossGainRtoL.gain, targetCross);
    setParam(spatialDelayLtoR.delayTime, targetDelay);
    setParam(spatialDelayRtoL.delayTime, targetDelay);
  } catch {}
}

export function applyAllAudioEffects() {
  const cfg = useConfig.getState().config;
  applyEqualizerSettings(cfg.equalizerEnabled, cfg.equalizerBands);
  applyChannelMode(cfg.equalizerChannelMode ?? "both");
  applySpatialAudio(
    cfg.spatialAudioEnabled ?? false,
    cfg.spatialAudioWidth ?? 0.7,
    cfg.spatialAudioBass ?? 0.6,
  );
}

async function closeAudioGate(ms = 18): Promise<void> {
  cancelFade();
  pauseFadePending = false;
  endFading = false;
  if (audioCtx && audioCtx.state === "running") {
    try {
      const now = audioCtx.currentTime;
      const sec = ms / 1000;
      if (streamGateNode) {
        streamGateNode.gain.cancelScheduledValues(now);
        streamGateNode.gain.setValueAtTime(streamGateNode.gain.value, now);
        streamGateNode.gain.linearRampToValueAtTime(0, now + sec);
      }
      if (gainNode) {
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(gainNode.gain.value, now);
        gainNode.gain.linearRampToValueAtTime(0, now + sec);
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, ms + 4));
  } else {
    if (streamGateNode) streamGateNode.gain.value = 0;
    if (gainNode) gainNode.gain.value = 0;
  }
}

function openAudioGate(rampMs = 35): void {
  if (audioCtx && audioCtx.state === "running" && streamGateNode) {
    try {
      const now = audioCtx.currentTime;
      streamGateNode.gain.cancelScheduledValues(now);
      streamGateNode.gain.setValueAtTime(0, now);
      streamGateNode.gain.linearRampToValueAtTime(1.0, now + rampMs / 1000);
    } catch {
      streamGateNode.gain.value = 1.0;
    }
  } else if (streamGateNode) {
    streamGateNode.gain.value = 1.0;
  }
}

function applyVolumeToOutput(vol: number) {
  const clamped = Math.max(0, Math.min(1, vol));
  audio.volume = clamped;
  if (gainNode && audioCtx) {
    try {
      if (audioCtx.state === "running") {
        gainNode.gain.setTargetAtTime(clamped, audioCtx.currentTime, 0.015);
      } else {
        gainNode.gain.value = clamped;
      }
    } catch {
      try {
        gainNode.gain.value = clamped;
      } catch {}
    }
  }
}

/** Lazily wires AnalyserNode + EQ filters + 3D Spatial + Channel Router + GainNode into the audio graph. */
export function ensureAnalyser(): AnalyserNode | null {
  if (isAndroid) return null;
  if (analyserNode) return analyserNode;
  try {
    const Ctx: typeof AudioContext =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new Ctx();

    try {
      audioCtx.destination.channelCount = 2;
      audioCtx.destination.channelCountMode = "explicit";
      audioCtx.destination.channelInterpretation = "speakers";
    } catch {}

    const src = audioCtx.createMediaElementSource(audio);
    try {
      src.channelCount = 2;
      src.channelCountMode = "explicit";
      src.channelInterpretation = "speakers";
    } catch {}

    // Input gate protects EQ filters, visualizer analyser and speakers from track-switch transients/thumps
    streamGateNode = audioCtx.createGain();
    streamGateNode.gain.value = 1.0;

    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 512;
    analyserNode.smoothingTimeConstant = 0.82;
    gainNode = audioCtx.createGain();

    const curVol = usePlayer.getState().muted ? 0 : usePlayer.getState().volume;
    gainNode.gain.value = curVol;

    // 1. Equalizer filters (5 bands)
    eqFilters = EQ_FREQUENCIES.map((freq, i) => {
      const f = audioCtx!.createBiquadFilter();
      f.frequency.value = freq;
      if (i === 0) {
        f.type = "lowshelf";
      } else if (i === EQ_FREQUENCIES.length - 1) {
        f.type = "highshelf";
      } else {
        f.type = "peaking";
        f.Q.value = 1.2;
      }
      return f;
    });

    // 2. 3D Spatial Audio nodes
    spatialBassNode = audioCtx.createBiquadFilter();
    spatialBassNode.type = "lowshelf";
    spatialBassNode.frequency.value = 60;
    spatialBassNode.gain.value = 0;

    spatialPunchNode = audioCtx.createBiquadFilter();
    spatialPunchNode.type = "peaking";
    spatialPunchNode.frequency.value = 115;
    spatialPunchNode.Q.value = 1.0;
    spatialPunchNode.gain.value = 0;

    spatialAirNode = audioCtx.createBiquadFilter();
    spatialAirNode.type = "highshelf";
    spatialAirNode.frequency.value = 10500;
    spatialAirNode.gain.value = 0;

    spatialCompressorNode = audioCtx.createDynamicsCompressor();
    spatialCompressorNode.threshold.value = -14;
    spatialCompressorNode.knee.value = 12;
    spatialCompressorNode.ratio.value = 2.5;
    spatialCompressorNode.attack.value = 0.008;
    spatialCompressorNode.release.value = 0.12;

    spatialSplitter = audioCtx.createChannelSplitter(2);
    spatialDirectL = audioCtx.createGain();
    spatialDirectL.gain.value = 1.0;
    spatialDirectR = audioCtx.createGain();
    spatialDirectR.gain.value = 1.0;

    spatialDelayLtoR = audioCtx.createDelay(0.05);
    spatialDelayLtoR.delayTime.value = 0.009;
    spatialDelayRtoL = audioCtx.createDelay(0.05);
    spatialDelayRtoL.delayTime.value = 0.009;

    spatialPinnaL = audioCtx.createBiquadFilter();
    spatialPinnaL.type = "lowpass";
    spatialPinnaL.frequency.value = 3500;

    spatialPinnaR = audioCtx.createBiquadFilter();
    spatialPinnaR.type = "lowpass";
    spatialPinnaR.frequency.value = 3500;

    spatialCrossGainLtoR = audioCtx.createGain();
    spatialCrossGainLtoR.gain.value = 0;
    spatialCrossGainRtoL = audioCtx.createGain();
    spatialCrossGainRtoL.gain.value = 0;

    spatialPreOutL = audioCtx.createGain();
    spatialPreOutR = audioCtx.createGain();

    // 3. Channel Router nodes (Both / Left / Right)
    channelGainLL = audioCtx.createGain();
    channelGainLL.gain.value = 1.0;
    channelGainRR = audioCtx.createGain();
    channelGainRR.gain.value = 1.0;
    channelGainRL = audioCtx.createGain();
    channelGainRL.gain.value = 0.0;
    channelGainLR = audioCtx.createGain();
    channelGainLR.gain.value = 0.0;

    channelFinalL = audioCtx.createGain();
    channelFinalR = audioCtx.createGain();
    channelMerger = audioCtx.createChannelMerger(2);

    // WIRING:
    // src -> streamGateNode -> eqFilters[0] -> ... -> eqFilters[4]
    src.connect(streamGateNode);
    let lastNode: AudioNode = streamGateNode;
    for (const filter of eqFilters) {
      lastNode.connect(filter);
      lastNode = filter;
    }

    // Parallel tap for visualizer analyser (downstream of gate & EQ)
    lastNode.connect(analyserNode);

    // Into 3D DSP chain
    lastNode.connect(spatialBassNode);
    spatialBassNode.connect(spatialPunchNode);
    spatialPunchNode.connect(spatialAirNode);
    spatialAirNode.connect(spatialCompressorNode);
    spatialCompressorNode.connect(spatialSplitter);

    // Splitter output 0 (Left):
    // Direct path
    spatialSplitter.connect(spatialDirectL, 0);
    spatialDirectL.connect(spatialPreOutL);
    // Crossfeed to Right
    spatialSplitter.connect(spatialPinnaL, 0);
    spatialPinnaL.connect(spatialDelayLtoR);
    spatialDelayLtoR.connect(spatialCrossGainLtoR);
    spatialCrossGainLtoR.connect(spatialPreOutR);

    // Splitter output 1 (Right):
    // Direct path
    spatialSplitter.connect(spatialDirectR, 1);
    spatialDirectR.connect(spatialPreOutR);
    // Crossfeed to Left
    spatialSplitter.connect(spatialPinnaR, 1);
    spatialPinnaR.connect(spatialDelayRtoL);
    spatialDelayRtoL.connect(spatialCrossGainRtoL);
    spatialCrossGainRtoL.connect(spatialPreOutL);

    // Into Channel Router
    spatialPreOutL.connect(channelGainLL);
    channelGainLL.connect(channelFinalL);
    spatialPreOutR.connect(channelGainRL);
    channelGainRL.connect(channelFinalL);

    spatialPreOutR.connect(channelGainRR);
    channelGainRR.connect(channelFinalR);
    spatialPreOutL.connect(channelGainLR);
    channelGainLR.connect(channelFinalR);

    // Merge Left and Right into stereo stream
    channelFinalL.connect(channelMerger, 0, 0);
    channelFinalR.connect(channelMerger, 0, 1);

    // Output through master gainNode (volume / fades) into speakers
    channelMerger.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    const cfg = useConfig.getState().config;
    applyEqualizerSettings(cfg.equalizerEnabled, cfg.equalizerBands);
    applyChannelMode(cfg.equalizerChannelMode ?? "both");
    applySpatialAudio(
      cfg.spatialAudioEnabled ?? false,
      cfg.spatialAudioWidth ?? 0.7,
      cfg.spatialAudioBass ?? 0.6,
    );

    if (audioCtx.state === "suspended") void audioCtx.resume();
  } catch {
    analyserNode = null;
    gainNode = null;
    streamGateNode = null;
    eqFilters = [];
  }
  return analyserNode;
}

/** Must run on every playback start: a suspended AudioContext would mute audio. */
function resumeAudioCtx() {
  if (audioCtx && audioCtx.state !== "running" && audioCtx.state !== "closed") void audioCtx.resume().catch(() => {});
}

export async function showTrackNotification(track: Track) {
  const title = track.title;
  const body = track.artist || "Yoxium";
  if (inTauri) {
    try {
      await ipc("show_desktop_notification", { title, body });
      return;
    } catch {}
  }
  if (typeof window !== "undefined" && "Notification" in window) {
    if (Notification.permission === "granted") {
      new Notification(title, { body, icon: track.cover || undefined });
    } else if (Notification.permission !== "denied") {
      void Notification.requestPermission().then((perm) => {
        if (perm === "granted") {
          new Notification(title, { body, icon: track.cover || undefined });
        }
      });
    }
  }
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "click",
    () => {
      if (audioCtx && audioCtx.state !== "running" && audioCtx.state !== "closed") void audioCtx.resume().catch(() => {});
    },
    { passive: true },
  );
  window.addEventListener(
    "keydown",
    () => {
      if (audioCtx && audioCtx.state !== "running" && audioCtx.state !== "closed") void audioCtx.resume().catch(() => {});
    },
    { passive: true },
  );
}

// ── In-memory sets of disliked items to prevent repeating in wave ─────
const dislikedTrackIds = new Set<string>();
const dislikedArtistIds = new Set<string>();

function fadeEnabled() {
  if (isAndroid) return false;
  return useConfig.getState().config.fadeEnabled !== false;
}

function cancelFade() {
  fadeToken++;
  if (fadeRaf) {
    cancelAnimationFrame(fadeRaf);
    fadeRaf = 0;
  }
}

/** Ramps output volume from `from` to `to` over `ms`; skips entirely when fades are off. */
function fadeVolume(from: number, to: number, ms: number, onDone?: () => void) {
  cancelFade();
  const token = ++fadeToken;
  if (!fadeEnabled() || ms <= 0 || Math.abs(from - to) < 0.01) {
    applyVolumeToOutput(to);
    onDone?.();
    return;
  }

  const start = performance.now();
  const step = (now: number) => {
    if (token !== fadeToken) return;
    const t = Math.min(1, (now - start) / ms);
    const eased = t * (2 - t);
    const cur = from + (to - from) * eased;
    applyVolumeToOutput(cur);
    if (t < 1) {
      fadeRaf = requestAnimationFrame(step);
    } else {
      fadeRaf = 0;
      applyVolumeToOutput(to);
      onDone?.();
    }
  };
  fadeRaf = requestAnimationFrame(step);
}

function fadeIn(ms = 350) {
  endFading = false;
  openAudioGate(Math.min(ms, 40));
  applyVolumeToOutput(0);
  const target = usePlayer.getState().muted ? 0 : usePlayer.getState().volume;
  fadeVolume(0, target, ms);
}

function fadeOutAndPause(ms = 350) {
  pauseFadePending = true;
  const current = usePlayer.getState().muted ? 0 : (audio.volume || usePlayer.getState().volume);
  fadeVolume(current, 0, ms, () => {
    audio.pause();
    applyVolumeToOutput(0);
    if (streamGateNode) streamGateNode.gain.value = 0;
  });
}

export const usePlayer = create<PlayerState>((set, get) => ({
  queue: [],
  order: [],
  orderPos: -1,
  playing: false,
  loading: false,
  error: null,
  position: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  loop: "off",
  shuffle: false,
  zen: false,
  wave: null,
  waveHistory: [],
  context: null,
  sleepTimerEndsAt: null,
  sleepAtTrackEnd: false,

  setSleepTimer: (option) => {
    if (option === null) {
      set({ sleepTimerEndsAt: null, sleepAtTrackEnd: false });
    } else if (option === "track") {
      set({ sleepTimerEndsAt: null, sleepAtTrackEnd: true });
    } else if (typeof option === "number" && option > 0) {
      set({ sleepTimerEndsAt: Date.now() + option * 60 * 1000, sleepAtTrackEnd: false });
    }
  },

  playNext: (track) => {
    const { queue, order, orderPos } = get();
    if (queue.length === 0) {
      get().playQueue([track], 0);
      return;
    }
    const newQueue = [...queue, track];
    const newIdx = newQueue.length - 1;
    const nextPos = Math.max(0, orderPos) + 1;
    const newOrder = [...order.slice(0, nextPos), newIdx, ...order.slice(nextPos)];
    set({ queue: newQueue, order: newOrder });
    void getCachedOrResolveStream(track).catch(() => {});
  },

  addToQueue: (track) => {
    const { queue, order } = get();
    if (queue.length === 0) {
      get().playQueue([track], 0);
      return;
    }
    const newQueue = [...queue, track];
    const newIdx = newQueue.length - 1;
    set({ queue: newQueue, order: [...order, newIdx] });
  },

  removeFromQueue: (orderIndex) => {
    const { order, orderPos } = get();
    if (orderIndex < 0 || orderIndex >= order.length) return;
    if (orderIndex === orderPos) {
      if (order.length <= 1) {
        audio.pause();
        set({ queue: [], order: [], orderPos: -1, playing: false });
        return;
      }
      get().next();
      const curOrder = get().order;
      const filtered = curOrder.filter((_, idx) => idx !== orderIndex);
      const newPos = Math.min(get().orderPos, filtered.length - 1);
      set({ order: filtered, orderPos: newPos });
      return;
    }
    const newOrder = order.filter((_, idx) => idx !== orderIndex);
    const newPos = orderIndex < orderPos ? orderPos - 1 : orderPos;
    set({ order: newOrder, orderPos: newPos });
  },

  clearQueue: () => {
    const { queue, order, orderPos } = get();
    if (orderPos >= 0 && order[orderPos] !== undefined && queue[order[orderPos]]) {
      const cur = queue[order[orderPos]];
      set({ queue: [cur], order: [0], orderPos: 0 });
    } else {
      audio.pause();
      set({ queue: [], order: [], orderPos: -1, playing: false });
    }
  },

  reorderQueue: (newOrder) => {
    const s = get();
    if (newOrder.length !== s.order.length || new Set(newOrder).size !== s.order.length || newOrder.some((i) => !s.order.includes(i))) return;
    const currentIndex = s.order[s.orderPos];
    set({ order: newOrder, orderPos: s.orderPos < 0 ? -1 : newOrder.indexOf(currentIndex) });
  },

  playQueue: (tracks, startIndex = 0, context = null) => {
    if (tracks.length === 0) return;
    const { shuffle } = get();
    const order = buildOrder(tracks.length, shuffle, startIndex);
    // Without shuffle the order is the identity, so the position is the
    // requested start index itself; with shuffle the start track sits at 0.
    const orderPos = shuffle ? 0 : startIndex;
    set({ queue: tracks, order, orderPos, position: 0, wave: null, context });
    void loadAndPlay(tracks[order[orderPos]], set, get);
  },

  playTrack: (track) => {
    get().playQueue([track], 0);
  },

  playQueueIndex: (targetPos: number) => {
    const s = get();
    const { queue, order, orderPos, wave, waveHistory } = s;
    if (targetPos < 0 || targetPos >= order.length) return;

    if (targetPos === orderPos) {
      if (!s.playing) {
        s.toggle();
      } else {
        s.seek(0);
      }
      return;
    }

    if (wave) {
      const current = currentTrack(s);
      if (current) {
        const isSkip = s.position < Math.max(0, s.duration - 5);
        void sendWaveFeedback(wave.sessionId, wave.batchId, {
          type: isSkip ? "skip" : "trackFinished",
          trackId: current.id,
          totalPlayedSeconds: s.position,
          timestamp: new Date().toISOString(),
        });
      }

      // If jumping forward in the queue, add all skipped tracks to waveHistory
      // so unplayed tracks are NEVER lost and can be found in the History tab
      if (targetPos > orderPos) {
        const newHistory = [...waveHistory];
        for (let i = Math.max(0, orderPos); i < targetPos; i++) {
          const skippedTrack = queue[order[i]];
          if (skippedTrack && !newHistory.some((t) => t.id === skippedTrack.id)) {
            newHistory.push(skippedTrack);
          }
        }
        set({ waveHistory: newHistory });
      }

      // Prefetch if near end of wave
      if (order.length - targetPos <= 2 && !wave.fetching) {
        void fetchMoreWaveTracks();
      }
    }

    set({ orderPos: targetPos, position: 0 });
    void loadAndPlay(queue[order[targetPos]], set, get);
  },

  startWave: async (seeds) => {
    set({ loading: true, error: null });
    try {
      const batch = await ipc<RotorBatch>("rotor_start", { seeds });
      if (!batch?.tracks || batch.tracks.length === 0) {
        set({ loading: false, error: "empty_wave" });
        return;
      }

      const recentIds = new Set(loadRecentWaveIds());
      const skipLiked = useConfig.getState().config.waveSkipLiked === true;
      const isLiked = (t: Track) => useLikes.getState().isLiked(t);
      const isDisliked = (t: Track) =>
        dislikedTrackIds.has(t.id) || (Boolean(t.artistId) && dislikedArtistIds.has(t.artistId!));

      let initialTracks = batch.tracks.filter(
        (t) => !isDisliked(t) && (!skipLiked || !isLiked(t)) && !recentIds.has(t.id)
      );
      if (initialTracks.length < 4) {
        initialTracks = batch.tracks.filter(
          (t) => !isDisliked(t) && (!skipLiked || !isLiked(t))
        );
      }
      if (initialTracks.length < 4) initialTracks = batch.tracks.filter((t) => !isDisliked(t));
      if (initialTracks.length === 0) initialTracks = batch.tracks;
      initialTracks = initialTracks.slice(0, 4);

      const order = initialTracks.map((_, i) => i);
      set({
        queue: initialTracks,
        order,
        orderPos: 0,
        position: 0,
        context: "My Wave",
        waveHistory: [initialTracks[0]],
        wave: {
          sessionId: batch.sessionId,
          batchId: batch.batchId,
          fetching: false,
          seeds,
          trackKeys: initialTracks.map((track) => `${track.provider}:${track.id}`),
        },
      });
      void sendWaveFeedback(batch.sessionId, batch.batchId, {
        type: "radioStarted",
        timestamp: new Date().toISOString(),
      });
      void loadAndPlay(initialTracks[0], set, get);

      // If initial deduplicated tracks are fewer than 4, proactively fetch more
      if (initialTracks.length < 4) {
        void fetchMoreWaveTracks();
      }
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  toggle: () => {
    const s = get();
    if (s.orderPos < 0) return;
    if (s.loading) {
      ++playGeneration;
      audio.pause();
      set({ loading: false, playing: false });
      return;
    }
    if (!s.playing || audio.paused) {
      // A previous pause fade must not pause audio after this play request.
      cancelFade();
      pauseFadePending = false;
      resumeAudioCtx();
      // If the audio element errored, lost its network connection, or stalled during a long pause:
      const isDead =
        audio.error != null ||
        audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE ||
        !audio.src ||
        (audio.readyState === HTMLMediaElement.HAVE_NOTHING && audio.currentTime > 0);

      if (isDead) {
        const cur = currentTrack(s);
        if (cur) {
          const savedPos = s.position;
          void loadAndPlay(cur, set, get, savedPos, true);
          return;
        }
      }

      const gen = ++playGeneration;
      applyVolumeToOutput(0);
      void audio
        .play()
        .then(() => {
          if (gen !== playGeneration) return;
          set({ playing: true, error: null });
          fadeIn(350);
          syncAndroidMediaNotification(currentTrack(get()), true);
        })
        .catch(() => {
          if (gen !== playGeneration) return;
          // If direct play fails after long sleep/pause, re-resolve stream seamlessly
          const cur = currentTrack(s);
          if (cur) {
            const savedPos = s.position;
            void loadAndPlay(cur, set, get, savedPos, true);
          } else {
            set({ playing: false, error: "audio_error" });
          }
        });
    } else {
      ++playGeneration;
      set({ playing: false });
      fadeOutAndPause(300);
      syncAndroidMediaNotification(currentTrack(get()), false);
    }
  },

  dislikeCurrent: async (kind) => {
    const s = get();
    const track = currentTrack(s);
    if (!track) return;

    // Instantly track in memory so it's filtered everywhere
    if (kind === "track") {
      dislikedTrackIds.add(track.id);
    } else if (track.artistId) {
      dislikedArtistIds.add(track.artistId);
    }

    // If the track was in Liked, remove it from Liked as well!
    if (useLikes.getState().isLiked(track)) {
      void useLikes.getState().toggle(track);
    }

    // Instantly advance without waiting for network request!
    get().next();

    // Send the network feedback in the background
    void (async () => {
      try {
        if (track.provider === "yandex") {
          if (s.wave) {
            if (kind === "track") {
              await ipc("rotor_dislike_track", {
                sessionId: s.wave.sessionId,
                batchId: s.wave.batchId,
                trackId: track.id,
              });
            } else if (track.artistId) {
              await ipc("rotor_dislike_artist", {
                sessionId: s.wave.sessionId,
                batchId: s.wave.batchId,
                artistId: track.artistId,
              });
            }
          } else {
            await ipc("yandex_set_dislike", { trackId: track.id });
          }
        }
      } catch {}
    })();
  },

  next: () => {
    const { queue, order, orderPos, loop, wave } = get();
    if (order.length === 0) return;

    if (wave) {
      const current = currentTrack(get());
      if (current) {
        const isSkip = get().position < Math.max(0, get().duration - 5);
        void sendWaveFeedback(wave.sessionId, wave.batchId, {
          type: isSkip ? "skip" : "trackFinished",
          trackId: current.id,
          totalPlayedSeconds: get().position,
          timestamp: new Date().toISOString(),
        });
      }
    }

    let nextPos = orderPos + 1;
    if (wave) {
      const skipLiked = useConfig.getState().config.waveSkipLiked === true;
      const isLiked = (t: Track) => useLikes.getState().isLiked(t);
      const isDisliked = (t: Track) =>
        dislikedTrackIds.has(t.id) || (Boolean(t.artistId) && dislikedArtistIds.has(t.artistId!));

      while (nextPos < order.length) {
        const candidate = queue[order[nextPos]];
        if (!candidate || (!isDisliked(candidate) && (!skipLiked || !isLiked(candidate)))) {
          break;
        }
        nextPos++;
      }
    }

    if (wave && order.length - nextPos <= 3 && !wave.fetching) {
      void fetchMoreWaveTracks();
    }

    if (nextPos >= order.length) {
      if (wave) {
        ++playGeneration;
        cancelFade();
        audio.pause();
        set({ loading: true, position: 0 });
        void fetchMoreWaveTracks().then(() => {
          const s = get();
          if (nextPos < s.order.length) {
            set({ orderPos: nextPos, position: 0 });
            void loadAndPlay(s.queue[s.order[nextPos]], set, get);
          } else if (useConfig.getState().config.waveAutoplay !== false) {
            // Retry fetch to ensure continuous background wave playback
            void fetchMoreWaveTracks().then(() => {
              const retryState = get();
              if (nextPos < retryState.order.length) {
                set({ orderPos: nextPos, position: 0 });
                void loadAndPlay(retryState.queue[retryState.order[nextPos]], set, get);
              } else {
                set({ loading: false, playing: false });
                syncAndroidMediaNotification(currentTrack(get()), false);
              }
            });
          } else {
            set({ loading: false, playing: false });
            syncAndroidMediaNotification(currentTrack(get()), false);
          }
        });
        return;
      }
      if (loop === "all") {
        set({ orderPos: 0, position: 0 });
        void loadAndPlay(queue[order[0]], set, get);
      } else {
        ++playGeneration;
        cancelFade();
        audio.pause();
        audio.currentTime = 0;
        set({ orderPos: order.length - 1, playing: false, position: 0 });
        syncAndroidMediaNotification(currentTrack(get()), false);
      }
      return;
    }
    set({ orderPos: nextPos, position: 0 });
    void loadAndPlay(queue[order[nextPos]], set, get);
  },

  prev: () => {
    const { queue, order, orderPos, position } = get();
    if (order.length === 0) return;
    if (position > 3) {
      get().seek(0);
      return;
    }
    const prevPos = orderPos - 1;
    const clamped = prevPos < 0 ? order.length - 1 : prevPos;
    set({ orderPos: clamped, position: 0 });
    void loadAndPlay(queue[order[clamped]], set, get);
  },

  seek: (sec) => {
    if (!Number.isFinite(sec)) return;
    const s = get();
    const clamped = Math.max(0, sec);
    // Seeking away from the end must cancel the end-fade and restore volume via applyVolumeToOutput!
    if (endFading || (s.duration > 0 && s.duration - clamped > 2.5)) {
      cancelFade();
      endFading = false;
      const targetVol = s.muted ? 0 : s.volume;
      applyVolumeToOutput(targetVol);
    }
    audio.currentTime = clamped;
    set({ position: clamped });
  },

  setVolume: (v) => {
    const volume = Math.min(1, Math.max(0, v));
    cancelFade();
    applyVolumeToOutput(volume);
    if (volume > 0) audio.muted = false;
    set({ volume, muted: volume === 0 ? get().muted : false });
    void useConfig.getState().update({ volume, muted: false });
  },

  applyStoredAudio: (volume, muted) => {
    applyVolumeToOutput(muted ? 0 : volume);
    audio.muted = muted;
    set({ volume, muted });
  },

  toggleMute: () => {
    const muted = !get().muted;
    applyVolumeToOutput(muted ? 0 : get().volume);
    audio.muted = muted;
    set({ muted });
    void useConfig.getState().update({ muted });
  },

  cycleLoop: () => {
    const { loop, wave } = get();
    // In Wave mode there is no finite queue to loop, so toggle directly between off and one.
    const next: LoopMode = wave
      ? (loop === "off" ? "one" : "off")
      : (loop === "off" ? "all" : loop === "all" ? "one" : "off");
    set({ loop: next });
    if (audio instanceof AndroidAudio) audio.setRepeatOne(next === "one");
  },

  toggleShuffle: () => {
    const { shuffle, queue, order, orderPos } = get();
    const nextShuffle = !shuffle;
    if (queue.length === 0) {
      set({ shuffle: nextShuffle });
      return;
    }
    const current = orderPos >= 0 ? order[orderPos] : 0;
    const nextOrder = buildOrder(queue.length, nextShuffle, current);
    const nextPos = nextOrder.indexOf(current);
    set({ shuffle: nextShuffle, order: nextOrder, orderPos: nextPos });
  },

  setZen: (v) => set({ zen: v }),
  setElapsed: (position, duration) => set({ position, duration }),
  restoreSession: () => {
    if (!ownsPlayerSession || sessionRestored) return;
    try {
      const raw = localStorage.getItem(PLAYER_SESSION_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Record<string, unknown>;
        const tracks = saved.tracks;
        const orderPos = saved.orderPos;
        if (Array.isArray(tracks) && tracks.length > 0 && tracks.length <= MAX_SAVED_TRACKS
          && tracks.every(isStoredTrack) && Number.isInteger(orderPos)
          && (orderPos as number) >= 0 && (orderPos as number) < tracks.length) {
          const track = tracks[orderPos as number] as Track;
          const duration = track.durationMs / 1000;
          const position = typeof saved.position === "number" && Number.isFinite(saved.position)
            ? Math.max(0, Math.min(saved.position, Math.max(0, duration - 1))) : 0;
          set({
            queue: tracks as Track[],
            order: tracks.map((_, index) => index),
            orderPos: orderPos as number,
            position,
            duration,
            playing: false,
            loading: false,
            error: null,
            loop: saved.loop === "one" || saved.loop === "all" ? saved.loop : "off",
            shuffle: saved.shuffle === true,
            wave: null,
            context: typeof saved.context === "string" ? saved.context : null,
          });
        }
      }
    } catch {
      // A damaged or unavailable snapshot must not prevent the app from opening.
    }
    sessionRestored = true;
  },
}));

const RECENT_WAVE_KEY = "yoxium_wave_recent_tracks";
const MAX_RECENT_WAVE = 150;

function loadRecentWaveIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_WAVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function recordRecentWaveId(id: string): void {
  try {
    const ids = loadRecentWaveIds().filter((x) => x !== id);
    ids.unshift(id);
    if (ids.length > MAX_RECENT_WAVE) ids.length = MAX_RECENT_WAVE;
    localStorage.setItem(RECENT_WAVE_KEY, JSON.stringify(ids));
  } catch {}
}

function sendWaveFeedback(
  sessionId: string,
  batchId: string,
  event: Record<string, unknown>,
) {
  return ipc("rotor_send_feedback", { sessionId, batchId, event }).catch(() => {});
}

async function fetchMoreWaveTracks() {
  const { wave } = usePlayer.getState();
  if (!wave || wave.fetching) return;
  usePlayer.setState({ wave: { ...wave, fetching: true } });
  try {
    let latest = usePlayer.getState();
    if (!latest.wave || latest.wave.sessionId !== wave.sessionId) return;

    const recentIds = new Set(loadRecentWaveIds());
    const skipLiked = useConfig.getState().config.waveSkipLiked === true;
    const isLiked = (t: Track) => useLikes.getState().isLiked(t);
    const isDisliked = (t: Track) =>
      dislikedTrackIds.has(t.id) || (Boolean(t.artistId) && dislikedArtistIds.has(t.artistId!));

    const TARGET_BATCH_SIZE = 4;
    const gatheredNewTracks: Track[] = [];
    const fallbackCandidates: Track[] = [];
    let lastBatchId = wave.batchId;
    let attempts = 0;
    const maxAttempts = 5;

    while (attempts < maxAttempts && gatheredNewTracks.length < TARGET_BATCH_SIZE) {
      attempts++;
      latest = usePlayer.getState();
      if (!latest.wave || latest.wave.sessionId !== wave.sessionId) break;

      // Pass upcoming queue IDs so Rotor knows client state and doesn't repeat them
      const upcomingIds = latest.order
        .slice(Math.max(0, latest.orderPos))
        .map((i) => latest.queue[i]?.id)
        .filter(Boolean) as string[];

      const batch = await ipc<RotorBatch>("rotor_next_tracks", {
        sessionId: latest.wave.sessionId,
        queue: upcomingIds.slice(0, 5),
      });

      if (!batch?.tracks || batch.tracks.length === 0) break;
      lastBatchId = batch.batchId;

      const existingIds = new Set(latest.queue.map((t) => t.id));
      for (const t of gatheredNewTracks) existingIds.add(t.id);
      for (const t of fallbackCandidates) existingIds.add(t.id);

      for (const t of batch.tracks) {
        if (existingIds.has(t.id) || isDisliked(t)) continue;
        if ((!skipLiked || !isLiked(t)) && !recentIds.has(t.id)) {
          gatheredNewTracks.push(t);
          existingIds.add(t.id);
          if (gatheredNewTracks.length >= TARGET_BATCH_SIZE) break;
        } else if (!isDisliked(t)) {
          fallbackCandidates.push(t);
          existingIds.add(t.id);
        }
      }
    }

    // If strict filters (recentIds / skipLiked) didn't give 4 tracks, fill remaining from fallback candidates
    while (gatheredNewTracks.length < TARGET_BATCH_SIZE && fallbackCandidates.length > 0) {
      const candidate = fallbackCandidates.shift()!;
      gatheredNewTracks.push(candidate);
    }

    // Final fallback: if still less than TARGET_BATCH_SIZE, do one more direct Rotor call with relaxed filter
    if (gatheredNewTracks.length < TARGET_BATCH_SIZE) {
      latest = usePlayer.getState();
      if (latest.wave && latest.wave.sessionId === wave.sessionId) {
        const existingIds = new Set(latest.queue.map((t) => t.id));
        for (const t of gatheredNewTracks) existingIds.add(t.id);
        try {
          const batch = await ipc<RotorBatch>("rotor_next_tracks", {
            sessionId: wave.sessionId,
            queue: [latest.queue[latest.order[latest.orderPos]]?.id].filter(Boolean) as string[],
          });
          if (batch?.tracks) {
            lastBatchId = batch.batchId;
            for (const t of batch.tracks) {
              if (!existingIds.has(t.id) && !isDisliked(t)) {
                gatheredNewTracks.push(t);
                existingIds.add(t.id);
                if (gatheredNewTracks.length >= TARGET_BATCH_SIZE) break;
              }
            }
          }
        } catch {}
      }
    }

    latest = usePlayer.getState();
    if (!latest.wave || latest.wave.sessionId !== wave.sessionId) return;

    // Ensure we append exactly a pack of TARGET_BATCH_SIZE (or whatever was gathered if Rotor truly ran dry)
    const toAppend = gatheredNewTracks.slice(0, TARGET_BATCH_SIZE);

    if (toAppend.length > 0) {
      const startIdx = latest.queue.length;
      const newOrder = [...latest.order, ...toAppend.map((_, i) => startIdx + i)];
      usePlayer.setState({
        queue: [...latest.queue, ...toAppend],
        order: newOrder,
        wave: { ...latest.wave, batchId: lastBatchId, fetching: false, trackKeys: [...(latest.wave.trackKeys ?? []), ...toAppend.map((track) => `${track.provider}:${track.id}`)] },
      });
    } else {
      usePlayer.setState({
        wave: { ...latest.wave, batchId: lastBatchId, fetching: false },
      });
    }
  } catch {
    const latest = usePlayer.getState();
    if (latest.wave) {
      usePlayer.setState({ wave: { ...latest.wave, fetching: false } });
    }
  }
}

// ── Zero-lag Stream Cache & Pre-fetching ──────────────────────────────
const streamCache = new Map<string, { promise: Promise<string>; expiresAt: number }>();

export function getCachedOrResolveStream(track: Track): Promise<string> {
  // Browser imports are already playable URLs, not filesystem paths for Rust.
  const localPath = (track.streamRef as { localPath?: unknown } | null)?.localPath;
  if (track.provider === "local" && typeof localPath === "string" && localPath.startsWith("blob:")) return Promise.resolve(localPath);
  const key = `${track.provider}:${track.id}`;
  const cached = streamCache.get(key);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.promise;
  }
  const promise = ipc<string>("resolve_stream", { track });
  streamCache.set(key, { promise, expiresAt: now + 5 * 60 * 1000 });
  void promise.catch(() => {
    if (streamCache.get(key)?.promise === promise) streamCache.delete(key);
  });
  return promise;
}

export function prefetchNextTrackStream() {
  const s = usePlayer.getState();
  if (s.order.length === 0 || s.orderPos < 0) return;
  const nextPos = s.orderPos + 1;
  let targetTrack: Track | null = null;
  if (nextPos < s.order.length) {
    targetTrack = s.queue[s.order[nextPos]] ?? null;
  } else if (s.loop === "all" && s.order.length > 0) {
    targetTrack = s.queue[s.order[0]] ?? null;
  }
  if (targetTrack && !streamCache.has(`${targetTrack.provider}:${targetTrack.id}`)) {
    void getCachedOrResolveStream(targetTrack).catch(() => {});
  }
}

function playbackTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("audio_timeout")), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

let playGeneration = 0;
let audioTrackKey = "";

async function loadAndPlay(
  track: Track,
  set: (partial: Partial<PlayerState>) => void,
  get: () => PlayerState,
  resumePosition = 0,
  fresh = false,
  attempt = 0,
): Promise<void> {
  if (audio instanceof AndroidAudio) audio.setRepeatOne(get().loop === "one");
  const gen = ++playGeneration;
  if (fresh) streamCache.delete(`${track.provider}:${track.id}`);

  set({
    loading: true,
    playing: false,
    error: null,
    position: Math.max(0, resumePosition),
    duration: track.durationMs / 1000,
  });

  // Smoothly fade out playing audio over 18ms before stopping to eliminate all pops/clicks
  await closeAudioGate(18);
  if (gen !== playGeneration) return;

  try {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  } catch {}

  try {
    const url = await playbackTimeout(getCachedOrResolveStream(track), 30000);
    // If a newer track request took over while resolving, abort immediately
    if (gen !== playGeneration) return;
    const cur = get().queue[get().order[get().orderPos]];
    if (cur?.id !== track.id || cur.provider !== track.provider) return;

    endFading = false;

    // Ensure audio and input gate start completely muted at 0 to suppress decoder priming spike
    if (audioCtx) {
      try {
        const now = audioCtx.currentTime;
        if (streamGateNode) {
          streamGateNode.gain.cancelScheduledValues(now);
          streamGateNode.gain.setValueAtTime(0, now);
        }
        if (gainNode) {
          gainNode.gain.cancelScheduledValues(now);
          gainNode.gain.setValueAtTime(0, now);
        }
      } catch {}
    }
    applyVolumeToOutput(0);

    audioTrackKey = `${track.provider}:${track.id}`;
    audio.src = url;
    audio.muted = get().muted;
    await playbackTimeout(audio.play(), 15000);

    if (gen !== playGeneration) return;
    if (resumePosition > 0 && Number.isFinite(resumePosition)) audio.currentTime = Math.min(resumePosition, Number.isFinite(audio.duration) ? audio.duration : resumePosition);
    mediaSession(track);
    resumeAudioCtx();
    set({ loading: false, playing: !audio.paused, error: null });

    // Smoothly open input gate and ramp master volume up to target (zero thump, zero visualizer jump!)
    const targetVol = get().muted ? 0 : get().volume;
    openAudioGate(35);

    if (fadeEnabled()) {
      fadeVolume(0, targetVol, 180);
    } else {
      if (audioCtx && audioCtx.state === "running" && gainNode) {
        try {
          const now = audioCtx.currentTime;
          gainNode.gain.cancelScheduledValues(now);
          gainNode.gain.setValueAtTime(0, now);
          gainNode.gain.linearRampToValueAtTime(targetVol, now + 0.035);
        } catch {
          applyVolumeToOutput(targetVol);
        }
      } else {
        applyVolumeToOutput(targetVol);
      }
    }

    // Pre-resolve next track stream in background so next transition is 100% instant
    setTimeout(() => {
      prefetchNextTrackStream();
    }, 1200);

    useRecent.getState().record(track);
    const cfg = useConfig.getState().config;
    if (cfg.trackNotifications) {
      void showTrackNotification(track);
    }

    const wave = get().wave;
    if (wave) {
      const history = get().waveHistory;
      if (!history.some((t) => t.id === track.id)) {
        set({ waveHistory: [...history, track] });
      }
      recordRecentWaveId(track.id);
      void sendWaveFeedback(wave.sessionId, wave.batchId, {
        type: "trackStarted",
        trackId: track.id,
        timestamp: new Date().toISOString(),
      });
    }
  } catch (err) {
    if (gen !== playGeneration) return;
    // A load race or user pause is not an error worth surfacing.
    if (err instanceof DOMException && err.name === "AbortError") {
      set({ loading: false, playing: false });
      return;
    }
    streamCache.delete(`${track.provider}:${track.id}`);
    if (attempt === 0) return loadAndPlay(track, set, get, resumePosition, true, 1);
    set({
      loading: false,
      playing: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ── Audio element events → store ──────────────────────────────────────
audio.addEventListener("timeupdate", () => {
  const s = usePlayer.getState();
  if (s.loading) return;
  usePlayer.setState({ position: audio.currentTime });

  // Pre-fetch next track stream 15s before ending for zero-lag gapless transitions
  if (s.playing && s.duration > 15 && s.duration - audio.currentTime <= 15) {
    prefetchNextTrackStream();
  }

  // Smooth ending: start the fade-out shortly before the track finishes.
  if (
    fadeEnabled() &&
    !endFading &&
    s.playing &&
    s.duration > 4 &&
    s.duration - audio.currentTime <= 1.8
  ) {
    endFading = true;
    fadeVolume(s.muted ? 0 : s.volume, 0, 1600);
  } else if (endFading && s.duration - audio.currentTime > 2.5) {
    // If the track jumped away from the end, cancel fade and restore volume
    cancelFade();
    endFading = false;
    applyVolumeToOutput(s.muted ? 0 : s.volume);
  }
});

function localDateToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Listening stats: record a 5-second tick while playback is running.
setInterval(() => {
  const s = usePlayer.getState();
  if (!s.playing || s.loading) return;
  const track = currentTrack(s);
  if (!track) return;
  void ipc("stats_record", {
    track,
    seconds: 5,
    context: s.context,
    date: localDateToday(),
  }).catch(() => {});
}, 5000);
audio.addEventListener("durationchange", () => {
  if (Number.isFinite(audio.duration)) {
    usePlayer.setState({ duration: audio.duration });
    const track = currentTrack(usePlayer.getState());
    if (track?.provider === "local" && audioTrackKey === `local:${track.id}` && audio.duration > 0 && !localMetadata(track).durationMs) {
      try { saveLocalMetadata(track, { durationMs: Math.round(audio.duration * 1000) }); }
      catch { /* Playback remains usable when browser storage is full. */ }
    }
  }
});
audio.addEventListener("play", () => {
  if (audio.paused || pauseFadePending) return; // Ignore an event from an earlier request.
  usePlayer.setState({ playing: true, error: null });
  resumeAudioCtx();
});
audio.addEventListener("pause", () => {
  if (!audio.paused || usePlayer.getState().loading) return;
  pauseFadePending = false;
  usePlayer.setState({ playing: false });
});
audio.addEventListener("error", () => {
  if (!audio.src) return;
  const s = usePlayer.getState();
  if (s.loading) return;
  // If an error happens while playing, attempt seamless recovery:
  if (s.playing) {
    const cur = currentTrack(s);
    if (cur) {
      const savedPos = s.position;
      void loadAndPlay(cur, usePlayer.setState, usePlayer.getState, savedPos, true);
      return;
    }
  }
  if (s.wave && useConfig.getState().config.waveAutoplay !== false) {
    setTimeout(() => {
      usePlayer.getState().next();
    }, 500);
    return;
  }
  usePlayer.setState({ playing: false, loading: false, error: "audio_error" });
});
audio.addEventListener("ended", () => {
  const s = usePlayer.getState();
  if (s.loading) return;

  if (s.sleepAtTrackEnd) {
    cancelFade();
    endFading = false;
    usePlayer.setState({ sleepAtTrackEnd: false, playing: false });
    audio.pause();
    applyVolumeToOutput(s.muted ? 0 : s.volume);
    return;
  }

  if (s.loop === "one") {
    cancelFade();
    endFading = false;
    audio.currentTime = 0;
    usePlayer.setState({ position: 0 });
    applyVolumeToOutput(0);
    void audio
      .play()
      .then(() => fadeIn(fadeEnabled() ? 350 : 35))
      .catch(() => {});
    return;
  }
  s.next();
});

// A broken connection may stop timeupdate without producing an error event.
let lastProgressAt = Date.now();
let progressTrack = "";
let previousPosition = -1;
let stalledRecoveries = 0;
setInterval(() => {
  const state = usePlayer.getState();
  const track = currentTrack(state);
  const key = track ? `${track.provider}:${track.id}` : "";
  const now = Date.now();
  if (key !== progressTrack || !state.playing || state.loading) {
    if (key !== progressTrack) stalledRecoveries = 0;
    progressTrack = key;
    previousPosition = audio.currentTime;
    lastProgressAt = now;
    return;
  }
  if (Math.abs(audio.currentTime - previousPosition) > 0.1) {
    previousPosition = audio.currentTime;
    lastProgressAt = now;
    stalledRecoveries = 0;
    resumeAudioCtx();
  } else if (track && now - lastProgressAt > 15000 && !audio.ended) {
    lastProgressAt = now;
    if (stalledRecoveries++ < 2) void loadAndPlay(track, usePlayer.setState, usePlayer.getState, state.position, true);
    else { audio.pause(); usePlayer.setState({ playing: false, loading: false, error: "audio_timeout" }); }
  }
}, 2000);

// Sleep timer monitor
setInterval(() => {
  const s = usePlayer.getState();
  if (s.sleepTimerEndsAt != null && s.playing) {
    const remainingMs = s.sleepTimerEndsAt - Date.now();
    if (remainingMs <= 0) {
      usePlayer.setState({ sleepTimerEndsAt: null, playing: false });
      fadeOutAndPause(600);
    } else if (remainingMs <= 15000 && !endFading) {
      endFading = true;
      fadeVolume(s.muted ? 0 : s.volume, 0, remainingMs);
    }
  }
}, 1000);

export function currentTrack(s: Pick<PlayerState, "queue" | "order" | "orderPos">): Track | null {
  if (s.orderPos < 0 || s.orderPos >= s.order.length) return null;
  return s.queue[s.order[s.orderPos]] ?? null;
}

// ── Mini Player Broadcast Sync ────────────────────────────────────────

const syncCh = getSyncChannel();

let miniActiveUntil = 0;
const broadcastFreqBins = new Uint8Array(128);
const broadcastTimeBins = new Uint8Array(128);

export function broadcastCurrentState() {
  if (Date.now() > miniActiveUntil) return;
  const s = usePlayer.getState();
  const track = currentTrack(s);
  const liked = Boolean(track && useLikes.getState().isLiked(track));
  const cfg = useConfig.getState().config;

  let freqs: number[] | undefined;
  let waveData: number[] | undefined;
  if (analyserNode && s.playing) {
    analyserNode.getByteFrequencyData(broadcastFreqBins);
    freqs = Array.from(broadcastFreqBins);

    analyserNode.getByteTimeDomainData(broadcastTimeBins);
    waveData = Array.from(broadcastTimeBins);
  }

  syncCh.postMessage({
    type: "STATE_SYNC",
    track,
    playing: s.playing,
    loading: s.loading,
    position: s.position,
    duration: s.duration,
    liked,
    volume: s.volume,
    muted: s.muted,
    loop: s.loop,
    frequencies: freqs,
    waveform: waveData,
    visualizerStyle: cfg.visualizerStyle,
    visualizerPosition: cfg.visualizerPosition,
    visualizerSize: cfg.visualizerSize,
    visualizerColor: cfg.visualizerColor,
    visualizerNeon: cfg.visualizerNeon,
    miniPlayerRepeat: cfg.miniPlayerRepeat,
    accentColor: cfg.accentColor ?? "#e12d2d",
    bgStyle: cfg.bgStyle,
    dynamicBlur: cfg.dynamicBlur,
    dynamicOpacity: cfg.dynamicOpacity,
    glassOpacity: cfg.glassOpacity,
    glassBlur: cfg.glassBlur,
    glassBlurScene: cfg.glassBlurScene === true,
  });
}

let broadcastTimer: number | null = null;
let lastBroadcastTime = 0;

function scheduleBroadcast() {
  if (Date.now() > miniActiveUntil) return;
  const now = performance.now();
  if (now - lastBroadcastTime >= 40) {
    if (broadcastTimer !== null) {
      cancelAnimationFrame(broadcastTimer);
      broadcastTimer = null;
    }
    lastBroadcastTime = now;
    broadcastCurrentState();
  } else if (broadcastTimer === null) {
    broadcastTimer = requestAnimationFrame(() => {
      broadcastTimer = null;
      lastBroadcastTime = performance.now();
      broadcastCurrentState();
    });
  }
}

// Broadcast on player store updates
usePlayer.subscribe(() => {
  scheduleBroadcast();
  schedulePlayerSessionSave();
});

if (ownsPlayerSession) {
  window.addEventListener("pagehide", () => {
    if (sessionSaveTimer) clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
    savePlayerSession();
  });
}

// Broadcast when user changes visualizer or player settings in Settings page
useConfig.subscribe((state, previous) => {
  const next = state.config, prev = previous.config;
  if (next.equalizerEnabled !== prev.equalizerEnabled || next.equalizerBands !== prev.equalizerBands) applyEqualizerSettings(next.equalizerEnabled, next.equalizerBands);
  if (next.equalizerChannelMode !== prev.equalizerChannelMode) applyChannelMode(next.equalizerChannelMode ?? "both");
  if (next.spatialAudioEnabled !== prev.spatialAudioEnabled || next.spatialAudioWidth !== prev.spatialAudioWidth || next.spatialAudioBass !== prev.spatialAudioBass) applySpatialAudio(next.spatialAudioEnabled ?? false, next.spatialAudioWidth ?? .7, next.spatialAudioBass ?? .6);
  scheduleBroadcast();
});

// Periodic broadcast during playback for smooth progress and mini-visualizer
setInterval(() => {
  const s = usePlayer.getState();
  if (s.playing) {
    broadcastCurrentState();
  }
}, 40);

// Listen for action messages from Mini Player
syncCh.addEventListener("message", (ev: MessageEvent<MiniPlayerSyncMessage>) => {
  const msg = ev.data;
  if (msg.type === "REQUEST_STATE") {
    miniActiveUntil = Date.now() + 10_000;
    broadcastCurrentState();
  } else if (msg.type === "ACTION") {
    miniActiveUntil = Date.now() + 10_000;
    const p = usePlayer.getState();
    const track = currentTrack(p);
    switch (msg.action) {
      case "toggle":
        p.toggle();
        break;
      case "next":
        p.next();
        break;
      case "prev":
        p.prev();
        break;
      case "seek":
        if (msg.value != null) p.seek(msg.value);
        break;
      case "toggleLike":
        if (track) void useLikes.getState().toggle(track);
        break;
      case "dislike":
        void p.dislikeCurrent("track");
        break;
      case "cycleLoop":
        p.cycleLoop();
        break;
      case "setVolume":
        if (msg.value != null) p.setVolume(msg.value);
        break;
      case "toggleMute":
        p.toggleMute();
        break;
    }
  }
});

// Keep the notification heart synchronized after a like, unlike, or library reload.
if (isAndroid) useLikes.subscribe(() => {
  const track = currentTrack(usePlayer.getState());
  if (track) (audio as unknown as AndroidAudio).metadata(track, useLikes.getState().isLiked(track));
});
