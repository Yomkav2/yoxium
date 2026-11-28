import { useEffect, useRef, useState } from "react";
import {
  Heart,
  Pause,
  Pin,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  ThumbsDown,
  X,
} from "lucide-react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Cover } from "../components/Cover";
import { DynamicArtworkBackdrop } from "../components/DynamicArtworkBackdrop";
import { GlassScene } from "../components/GlassScene";
import { HoverVolumeSlider } from "../components/HoverVolumeSlider";
import { ProviderBadge } from "../components/ProviderBadge";
import { drawVisualizerFrame } from "../components/Visualizer";
import { getSyncChannel, type MiniPlayerAction, type MiniPlayerSyncMessage } from "../lib/broadcast";
import { useConfig } from "../lib/config";
import { ipc } from "../lib/ipc";
import type { AppConfig, Track } from "../lib/types";
import { cn } from "../lib/format";
import { applyAccentColor } from "../lib/theme";

export function MiniPlayer() {
  const { config } = useConfig();
  const [track, setTrack] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [liked, setLiked] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState<"off" | "all" | "one">("off");
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [visualizerStyle, setVisualizerStyle] = useState<"bars" | "pulse" | "circle">(config.visualizerStyle ?? "bars");
  const [visualizerPosition, setVisualizerPosition] = useState<"bottom" | "top" | "left" | "right" | "edges">(config.visualizerPosition ?? "bottom");
  const [visualizerSize, setVisualizerSize] = useState<number>(config.visualizerSize ?? 1.0);
  const [visualizerColor, setVisualizerColor] = useState<string>(config.visualizerColor ?? "accent");
  const [visualizerNeon, setVisualizerNeon] = useState<boolean>(config.visualizerNeon !== false);
  const [showRepeat, setShowRepeat] = useState<boolean>(config.miniPlayerRepeat !== false);
  const bgStyle = useConfig((s) => s.config.bgStyle ?? "default");
  const glassOpacity = useConfig((s) => s.config.glassOpacity ?? 0.4);
  const glassBlur = useConfig((s) => s.config.glassBlur ?? 20);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const styleRef = useRef(visualizerStyle);
  const positionRef = useRef(visualizerPosition);
  const sizeRef = useRef(visualizerSize);
  const colorRef = useRef(visualizerColor);
  const neonRef = useRef(visualizerNeon);
  const accentColorRef = useRef(config.accentColor || "#e12d2d");
  const playingRef = useRef(playing);
  const targetFreqRef = useRef<number[]>([]);
  const smoothedFreqRef = useRef<number[]>(new Array(128).fill(0));
  const targetWaveRef = useRef<number[]>([]);
  const smoothedWaveRef = useRef<number[]>(new Array(128).fill(128));
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    styleRef.current = visualizerStyle;
  }, [visualizerStyle]);

  useEffect(() => {
    positionRef.current = visualizerPosition;
  }, [visualizerPosition]);

  useEffect(() => {
    sizeRef.current = visualizerSize;
  }, [visualizerSize]);

  useEffect(() => {
    colorRef.current = visualizerColor;
  }, [visualizerColor]);

  useEffect(() => {
    neonRef.current = visualizerNeon;
  }, [visualizerNeon]);

  useEffect(() => {
    if (config.accentColor) {
      accentColorRef.current = config.accentColor;
      applyAccentColor(config.accentColor);
    }
  }, [config.accentColor]);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    const ch = getSyncChannel();
    channelRef.current = ch;

    // The main window owns persistence; mirrored values must not save an old
    // mini-player snapshot over freshly edited application settings.
    const applySyncedConfig = (partial: Partial<AppConfig>) => useConfig.setState((state) => Object.entries(partial).some(([key,value]) => state.config[key as keyof AppConfig] !== value) ? { config: { ...state.config, ...partial } } : state);
    const onMessage = (ev: MessageEvent<MiniPlayerSyncMessage>) => {
      const msg = ev.data;
      if (msg.type === "STATE_SYNC") {
        setTrack(previous => previous?.id === msg.track?.id && previous?.provider === msg.track?.provider && previous?.title === msg.track?.title && previous?.artist === msg.track?.artist && previous?.cover === msg.track?.cover && previous?.album === msg.track?.album ? previous : msg.track);
        setPlaying(msg.playing);
        playingRef.current = msg.playing;
        setLoading(msg.loading);
        setPosition(msg.position);
        setDuration(msg.duration);
        setLiked(msg.liked);
        if (msg.volume != null) setVolume(msg.volume);
        if (msg.muted != null) setMuted(msg.muted);
        if (msg.loop != null) setLoop(msg.loop);
        if (msg.accentColor) {
          accentColorRef.current = msg.accentColor;
          applyAccentColor(msg.accentColor);
        }
        if (msg.visualizerStyle) {
          setVisualizerStyle(msg.visualizerStyle);
          styleRef.current = msg.visualizerStyle;
        }
        if (msg.visualizerPosition) {
          setVisualizerPosition(msg.visualizerPosition);
          positionRef.current = msg.visualizerPosition;
        }
        if (msg.visualizerSize != null) {
          setVisualizerSize(msg.visualizerSize);
          sizeRef.current = msg.visualizerSize;
        }
        if (msg.visualizerColor) {
          setVisualizerColor(msg.visualizerColor);
          colorRef.current = msg.visualizerColor;
        }
        if (msg.visualizerNeon != null) {
          setVisualizerNeon(msg.visualizerNeon);
          neonRef.current = msg.visualizerNeon;
        }
        if (msg.miniPlayerRepeat != null) {
          setShowRepeat(msg.miniPlayerRepeat);
        }
        if (msg.bgStyle !== undefined) {
          applySyncedConfig({ bgStyle: msg.bgStyle });
        }
        if (msg.dynamicBlur != null) {
          applySyncedConfig({ dynamicBlur: msg.dynamicBlur });
        }
        if (msg.dynamicOpacity != null) {
          applySyncedConfig({ dynamicOpacity: msg.dynamicOpacity });
        }
        if (msg.glassOpacity != null) {
          applySyncedConfig({ glassOpacity: msg.glassOpacity });
        }
        if (msg.glassBlur != null) {
          applySyncedConfig({ glassBlur: msg.glassBlur });
        }
        if (msg.glassBlurScene != null) {
          applySyncedConfig({ glassBlurScene: msg.glassBlurScene });
        }
        if (msg.frequencies) {
          targetFreqRef.current = msg.frequencies;
        }
        if (msg.waveform) {
          targetWaveRef.current = msg.waveform;
        }
      }
    };

    ch.addEventListener("message", onMessage);
    // Request initial state from main window
    ch.postMessage({ type: "REQUEST_STATE" });
    const heartbeat = setInterval(() => ch.postMessage({ type: "REQUEST_STATE" }), 2000);

    // Sync initial always-on-top state
    try {
      const win = getCurrentWebviewWindow();
      win.isAlwaysOnTop().then((aot) => setAlwaysOnTop(aot)).catch(() => {});
    } catch {}

    return () => {
      clearInterval(heartbeat);
      ch.removeEventListener("message", onMessage);
    };
  }, []);

  const sendAction = (action: MiniPlayerAction, value?: number) => {
    channelRef.current?.postMessage({
      type: "ACTION",
      action,
      value,
    });
  };

  const toggleAlwaysOnTop = async () => {
    try {
      const next = !alwaysOnTop;
      const win = getCurrentWebviewWindow();
      await win.setAlwaysOnTop(next);
      await ipc("set_mini_player_always_on_top", { alwaysOnTop: next }).catch(() => {});
      setAlwaysOnTop(next);
    } catch {}
  };

  const closeWindow = async () => {
    try {
      await ipc("close_mini_player");
    } catch {
      const win = getCurrentWebviewWindow();
      await win.hide();
    }
  };

  const pct = duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0;

  // Ultra-smooth 60 FPS visualizer render loop using 1-to-1 shared engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dpr = window.devicePixelRatio || 1;
    const resize = () => {
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
    };
    resize();
    window.addEventListener("resize", resize);

    let animId = 0;
    const render = () => {
      animId = requestAnimationFrame(render);

      const w = canvas.width;
      const h = canvas.height;
      if (w === 0 || h === 0) return;

      const isPlaying = playingRef.current;
      const targets = isPlaying ? targetFreqRef.current : [];
      const smoothed = smoothedFreqRef.current;
      const rawWave = targetWaveRef.current;
      const smoothedWave = smoothedWaveRef.current;

      if (isPlaying && rawWave.length > 0) {
        for (let i = 0; i < smoothedWave.length; i++) {
          const rawIdx = Math.floor((i / smoothedWave.length) * rawWave.length);
          const targetVal = rawWave[rawIdx] ?? 128;
          smoothedWave[i] += (targetVal - smoothedWave[i]) * 0.35;
        }
      } else {
        for (let i = 0; i < smoothedWave.length; i++) {
          smoothedWave[i] += (128 - smoothedWave[i]) * 0.15;
        }
      }

      let activeEnergy = 0;
      for (let i = 0; i < smoothed.length; i++) {
        const target = targets[i] ?? 0;
        smoothed[i] += (target - smoothed[i]) * 0.22;
        activeEnergy += smoothed[i];
      }

      ctx.clearRect(0, 0, w, h);
      if (activeEnergy < 0.5) return;

      const timeSec = performance.now() / 1000;
      drawVisualizerFrame(
        ctx,
        w,
        h,
        dpr,
        smoothed,
        smoothedWave,
        {
          style: styleRef.current,
          position: positionRef.current,
          size: sizeRef.current,
          color: colorRef.current,
          accentColor: accentColorRef.current || "#e12d2d",
          neon: neonRef.current,
        },
        timeSec,
      );
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div
      className={cn(
        "relative flex h-screen w-screen box-border flex-col select-none overflow-hidden bg-black text-text-1 border border-white/10 rounded-2xl p-3 shadow-2xl",
        bgStyle === "glass" && "theme-glass",
      )}
      style={{
        ...(bgStyle === "glass"
          ? ({
              "--glass-opacity": String(glassOpacity),
              "--glass-opacity-2": String(Math.min(1, glassOpacity + 0.15)),
              "--glass-opacity-3": String(Math.min(1, glassOpacity + 0.25)),
              "--glass-blur": `${glassBlur}px`,
              "--glass-filter": glassBlur > 0 ? `blur(${glassBlur}px)` : "none",
            } as React.CSSProperties)
          : {}),
      }}
    >
      {/* Dynamic artwork backdrop */}
      <GlassScene>
        <DynamicArtworkBackdrop cover={track?.cover} />

        {/* Background Visualizer Canvas (1-to-1 identical with main app) */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          style={{
            willChange: "transform",
            transform: "translateZ(0)",
            contain: "strict",
          }}
          className="pointer-events-none absolute inset-0 z-0 h-full w-full opacity-75"
        />

      </GlassScene>
      {/* Top drag area & window controls */}
      <div
        data-tauri-drag-region
        className="relative z-10 flex items-center justify-between pb-2 -mx-1 px-1 cursor-grab active:cursor-grabbing border-b border-white/5"
      >
        <span className="font-syncopate uppercase tracking-widest text-[10px] font-bold text-text-1">
          YOXIUM MINI
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleAlwaysOnTop}
            title={alwaysOnTop ? "Unpin always on top" : "Pin always on top"}
            className={cn(
              "grid h-6 w-6 place-items-center rounded-full transition-colors outline-none border-0 focus:outline-none focus-visible:outline-none",
              alwaysOnTop ? "text-accent bg-accent/15" : "text-text-3 hover:text-text-1 hover:bg-surface-2"
            )}
          >
            <Pin size={12} className={alwaysOnTop ? "fill-accent" : ""} />
          </button>
          <button
            type="button"
            onClick={closeWindow}
            title="Close"
            className="grid h-6 w-6 place-items-center rounded-full text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1 outline-none border-0 focus:outline-none"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Middle: Track info */}
      <div className="relative z-10 flex flex-1 items-center gap-3 py-2 min-w-0">
        <Cover src={track?.cover} size={54} rounded="rounded-xl" className="shadow-lg border border-white/10" />

        <div className="flex flex-1 flex-col justify-center min-w-0">
          <p className="truncate text-xs font-bold text-text-1">
            {track?.title ?? "Nothing playing"}
          </p>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-text-2">
            <span className="truncate">{track?.artist ?? "—"}</span>
            {track && <ProviderBadge provider={track.provider} className="h-3 w-3" />}
          </div>
        </div>
      </div>

      {/* Bottom: Progress bar + transport buttons */}
      <div className="relative z-10 flex flex-col gap-1.5 pt-1">
        {/* Progress bar */}
        <div
          onClick={(e) => {
            if (duration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const clickFrac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            sendAction("seek", clickFrac * duration);
          }}
          className="group relative h-1.5 w-full cursor-pointer rounded-full bg-[#1b1c21] overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[color-mix(in_srgb,var(--color-accent)_40%,black)] to-accent"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Controls row */}
        <div className="flex items-center justify-between px-1">
          {/* Left actions: Dislike & Volume slider */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => sendAction("dislike")}
              disabled={!track}
              title="Don't recommend"
              className="grid h-7 w-7 place-items-center rounded-lg text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1 disabled:opacity-40"
            >
              <ThumbsDown size={14} />
            </button>
            <HoverVolumeSlider
              compact
              volume={volume}
              muted={muted}
              onVolume={(v) => sendAction("setVolume", v)}
              onToggleMute={() => sendAction("toggleMute")}
            />
          </div>

          {/* Transport buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => sendAction("prev")}
              disabled={!track}
              className="grid h-7 w-7 place-items-center rounded-lg text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1 disabled:opacity-40"
            >
              <SkipBack size={15} fill="currentColor" strokeWidth={0} />
            </button>

            {/* Play / Pause button in clean minimal white */}
            <button
              type="button"
              onClick={() => sendAction("toggle")}
              disabled={!track}
              className="grid h-8 w-8 place-items-center rounded-full bg-text-1 text-black shadow-lg transition-transform active:scale-95 hover:scale-105 disabled:opacity-40"
            >
              {loading ? (
                <span className="h-3.5 w-3.5 rounded-full border-2 border-black/20 border-t-black spinner" />
              ) : playing ? (
                <Pause size={14} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={14} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => sendAction("next")}
              disabled={!track}
              className="grid h-7 w-7 place-items-center rounded-lg text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1 disabled:opacity-40"
            >
              <SkipForward size={15} fill="currentColor" strokeWidth={0} />
            </button>
          </div>

          {/* Right actions: Repeat & Like */}
          <div className="flex items-center gap-1">
            {showRepeat && (
              <button
                type="button"
                onClick={() => sendAction("cycleLoop")}
                title={loop === "one" ? "Repeat: track" : loop === "all" ? "Repeat: all" : "Repeat: off"}
                className={cn(
                  "grid h-7 w-7 place-items-center rounded-lg transition-colors hover:bg-surface-2",
                  loop !== "off" ? "text-accent" : "text-text-3 hover:text-text-1"
                )}
              >
                {loop === "one" ? <Repeat1 size={14} /> : <Repeat size={14} />}
              </button>
            )}

            <button
              type="button"
              onClick={() => sendAction("toggleLike")}
              disabled={!track}
              title={liked ? "Unlike" : "Like"}
              className={cn(
                "grid h-7 w-7 place-items-center rounded-lg transition-colors hover:bg-surface-2 disabled:opacity-40",
                liked ? "text-accent" : "text-text-3 hover:text-text-1"
              )}
            >
              <Heart size={15} fill={liked ? "currentColor" : "none"} strokeWidth={liked ? 0 : 2} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
