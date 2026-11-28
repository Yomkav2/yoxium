import {
  ChevronDown,
  Heart,
  Maximize2,
  Mic2,
  Minimize2,
  Music2,
  Pause,
  Pin,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  ThumbsDown,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useCoverModal } from "../lib/coverModal";
import { cn } from "../lib/format";
import { usePinned } from "../lib/pinned";
import { useLikes } from "../lib/likes";
import { currentTrack, usePlayer } from "../lib/player";
import { useIsMobile } from "../lib/useIsMobile";
import { Cover } from "./Cover";
import { ArtistLinks } from "./ArtistLinks";
import { DynamicArtworkBackdrop } from "./DynamicArtworkBackdrop";
import { GlassScene } from "./GlassScene";
import { HoverVolumeSlider } from "./HoverVolumeSlider";
import { IconButton } from "./IconButton";
import { Lyrics } from "./Lyrics";
import { ProviderBadge } from "./ProviderBadge";
import { RainBackdrop } from "./RainBackdrop";
import { PlaybackSeekBar } from "./PlaybackSeekBar";
import { useShallow } from "zustand/react/shallow";
import { TrackList } from "./TrackList";
import { Visualizer } from "./Visualizer";

export function ZenMode() {
  const { t } = useTranslation();
  const s = usePlayer(useShallow(state => ({ track: currentTrack(state), playing: state.playing, loop: state.loop, shuffle: state.shuffle, volume: state.volume, muted: state.muted, next: state.next, prev: state.prev, toggle: state.toggle, setVolume: state.setVolume, setZen: state.setZen, toggleMute: state.toggleMute, toggleShuffle: state.toggleShuffle, cycleLoop: state.cycleLoop, dislikeCurrent: state.dislikeCurrent, zen: state.zen, queue: state.queue, order: state.order, orderPos: state.orderPos, playQueueIndex: state.playQueueIndex })));
  const isMobile = useIsMobile();
  const [mobileTab, setMobileTab] = useState<"cover" | "lyrics">("cover");
  const zenLayout = useConfig((c) => c.config.zenLayout);
  const backgroundMode = useConfig(c => c.config.zenBackgroundMode ?? "inherit");
  const ownBackground = useConfig(c => c.config.zenCustomBackground);
  const appBackground = useConfig(c => c.config.customBackground);
  const customBg = backgroundMode === "custom" ? ownBackground : appBackground;
  const lyricsPosition = useConfig(c => c.config.zenLyricsPosition ?? "left");
  const progressive = useConfig(c => c.config.zenProgressiveLyrics === true);
  const transitionMs = useConfig(c => c.config.animationPreset === "none" ? 0 : c.config.animationPreset === "fast" ? 130 : 200);
  const [mounted, setMounted] = useState(s.zen);
  useEffect(() => {
    if (s.zen) { setMounted(true); return; }
    const timer = setTimeout(() => setMounted(false), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : transitionMs);
    return () => clearTimeout(timer);
  }, [s.zen, transitionMs]);
  const bgOpacity = useConfig((c) => c.config.backgroundOpacity ?? 0.35);
  const bgBlur = useConfig((c) => c.config.backgroundBlur ?? 0);
  const zenBlur = useConfig((c) => c.config.zenBlur ?? 0);
  const visualizerInZen = useConfig((c) => c.config.visualizerInZen === true);
  const bgStyle = useConfig((c) => c.config.bgStyle ?? "default");
  const glassOpacity = useConfig((c) => c.config.glassOpacity ?? 0.4);
  const glassBlur = useConfig((c) => c.config.glassBlur ?? 20);
  const track = s.track;
  const liked = useLikes((store) => Boolean(store.loaded && track && store.isLiked(track)));
  const pinned = usePinned((store) => Boolean(track && store.isPinned(track)));
  const togglePin = usePinned((store) => store.toggle);
  const toggleLike = useLikes((store) => store.toggle);
  if (!mounted || !track) return null;

  const playing = s.playing;
  const toggle = s.toggle;

  const pinButton = <IconButton aria-label={pinned ? t("menu.unpin") : t("menu.pin")} title={pinned ? t("menu.unpin") : t("menu.pin")} active={pinned} onClick={() => void togglePin(track)}><Pin size={18} /></IconButton>;

  const controls = (
    <div className="flex flex-wrap items-center justify-center gap-2.5">
      {pinButton}
      <IconButton
        aria-label={t("menu.dislikeTrack")}
        title={t("menu.dislikeTrack")}
        onClick={() => void s.dislikeCurrent("track")}
        className="h-10 w-10 text-text-3 hover:text-text-1"
      >
        <ThumbsDown size={18} />
      </IconButton>
      <button
        type="button"
        aria-label={liked ? t("menu.unlike") : t("menu.like")}
        title={liked ? t("menu.unlike") : t("menu.like")}
        onClick={() => void toggleLike(track)}
        className="grid h-10 w-10 place-items-center rounded-lg transition-colors hover:bg-surface-2"
      >
        <Heart
          size={19}
          fill={liked ? "currentColor" : "none"}
          strokeWidth={liked ? 0 : 2}
          className={cn(
            "transition-transform duration-150 active:scale-75",
            liked ? "text-accent fill-accent" : "text-text-3 hover:text-text-1",
          )}
        />
      </button>
      <IconButton aria-label={t("player.shuffle")} active={s.shuffle} onClick={s.toggleShuffle}>
        <Shuffle size={17} />
      </IconButton>
      <IconButton aria-label={t("player.previous")} onClick={s.prev}>
        <SkipBack size={20} fill="currentColor" strokeWidth={0} />
      </IconButton>
      <button
        onClick={toggle}
        aria-label={playing ? t("player.pause") : t("player.play")}
        className="grid h-12 w-12 place-items-center rounded-full bg-text-1 text-black raised transition-transform hover:scale-[1.04]"
      >
        {playing ? (
          <Pause size={20} fill="currentColor" strokeWidth={0} />
        ) : (
          <Play size={20} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
        )}
      </button>
      <IconButton aria-label={t("player.next")} onClick={s.next}>
        <SkipForward size={20} fill="currentColor" strokeWidth={0} />
      </IconButton>
      <IconButton
        aria-label={s.loop === "one" ? t("player.loopOne") : t("player.loop")}
        active={s.loop !== "off"}
        onClick={s.cycleLoop}
      >
        {s.loop === "one" ? <Repeat1 size={18} /> : <Repeat size={17} />}
      </IconButton>
      <HoverVolumeSlider
        volume={s.volume}
        muted={s.muted}
        onVolume={s.setVolume}
        onToggleMute={s.toggleMute}
      />
    </div>
  );

  const trackInfo = (
    <div className="flex min-w-0 flex-col items-center text-center">
      <div
        role="button"
        tabIndex={0}
        onClick={() => track.cover && useCoverModal.getState().show(track)}
        title={t("menu.viewCover", "View cover")}
        className="group relative aspect-square shrink-0 cursor-pointer outline-none transition-transform hover:scale-[1.02]"
        style={{width: lyricsPosition === "top" || lyricsPosition === "bottom" ? "min(16vh, 160px)" : "min(30vw, 280px, 38vh)"}}
      >
        <Cover src={track.cover} rounded="rounded-xl" track={track} className="aspect-square w-full shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)]" />
        {track.cover && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
            <Maximize2 size={24} className="text-white drop-shadow-md" />
          </div>
        )}
      </div>
      <h1 className="mt-6 max-w-md text-2xl font-bold leading-tight text-text-1">{track.title}</h1>
      <p className="mt-1.5 flex items-center gap-2 text-[15px] text-text-2">
        <ArtistLinks track={track} onNavigate={() => s.setZen(false)} className="hover:text-text-1" />
        <ProviderBadge provider={track.provider} />
      </p>
    </div>
  );

  return (
    <div
      className={cn(
        "zen-in fixed inset-0 z-50 flex flex-col bg-bg transition-opacity duration-200 motion-reduce:transition-none",
        s.zen ? "opacity-100" : "opacity-0 pointer-events-none",
        bgStyle === "glass" && "theme-glass",
      )}
      style={{
        transitionDuration: `${transitionMs}ms`,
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
        {backgroundMode !== "custom" && <DynamicArtworkBackdrop cover={track.cover} extraBlur={zenBlur} />}

        {/* Atmospheric rain weather effect */}
        <RainBackdrop />

        {/* custom user background image, same treatment as the app backdrop */}
        {customBg && (backgroundMode === "custom" || bgStyle !== "dynamic") && (
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="absolute -inset-6 bg-cover bg-center bg-no-repeat"
              style={{
                backgroundImage: `url("${customBg}")`,
                opacity: bgOpacity,
                filter: bgBlur + zenBlur > 0 ? `blur(${bgBlur + zenBlur}px)` : undefined,
                transform: "translateZ(0)",
                willChange: "transform",
              }}
            />
          </div>
        )}

        {/* optional background visualizer inside zen */}
        {visualizerInZen && <Visualizer zen />}

        {/* same accent glow, anchored to the logo corner */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
          style={{
            background:
              "radial-gradient(560px 300px at 44px 0%, color-mix(in srgb, var(--color-accent) 10%, transparent), transparent 70%)",
          }}
        />

      </GlassScene>
      {isMobile ? (
        <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-between px-5 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] pt-[calc(env(safe-area-inset-top,0px)+12px)]">
          {/* Top header row: ChevronDown to close, "Now Playing" title, and Lyrics toggle */}
          <div className="flex items-center justify-between pb-2">
            <button
              type="button"
              onClick={() => s.setZen(false)}
              aria-label={t("zen.exit")}
              className="grid h-10 w-10 place-items-center rounded-full bg-white/5 text-text-2 hover:bg-white/10 hover:text-white transition-colors active:scale-95 cursor-pointer"
            >
              <ChevronDown size={22} />
            </button>
            <div className="text-center">
              <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-text-3 font-syncopate">
                YOXIUM
              </span>
              <p className="text-[11px] font-medium text-text-2">
                {mobileTab === "lyrics" ? t("zen.lyrics") : t("player.nowPlaying")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileTab((prev) => (prev === "cover" ? "lyrics" : "cover"))}
              aria-label="Toggle Lyrics"
              className={cn(
                "grid h-10 w-10 place-items-center rounded-full border transition-all active:scale-95 cursor-pointer",
                mobileTab === "lyrics"
                  ? "border-accent/50 bg-white/10 text-accent font-semibold"
                  : "border-white/10 bg-white/5 text-text-2 hover:bg-white/10 hover:text-white",
              )}
            >
              {mobileTab === "lyrics" ? <Music2 size={18} /> : <Mic2 size={18} />}
            </button>
          </div>

          {/* Middle: Cover view or Lyrics view */}
          {mobileTab === "lyrics" ? (
            <div className="min-h-0 flex-1 py-4 overflow-hidden">
              <Lyrics progressive={progressive} track={track} className="h-full" />
            </div>
          ) : (
            <div className="my-auto flex flex-col items-center justify-center py-4">
              <div
                role="button"
                tabIndex={0}
                onClick={() => track.cover && useCoverModal.getState().show(track)}
                className="relative aspect-square w-[68vw] max-w-[280px] cursor-pointer outline-none transition-transform active:scale-95"
              >
                <Cover
                  src={track.cover}
                  size={280}
                  rounded="rounded-2xl"
                  track={track}
                  className="h-full w-full object-cover shadow-[0_20px_50px_rgba(0,0,0,0.85)] border border-white/10"
                />
              </div>

              <div className="mt-6 w-full max-w-sm px-2 text-center">
                <h1 className="truncate text-xl font-bold text-text-1">{track.title}</h1>
                <p className="mt-1 flex items-center justify-center gap-2 truncate text-sm text-text-2">
                  <ArtistLinks track={track} onNavigate={() => s.setZen(false)} className="hover:text-text-1" />
                  <ProviderBadge provider={track.provider} />
                </p>
              </div>
            </div>
          )}

          {/* Bottom player controls container */}
          <div className="mt-auto w-full max-w-sm mx-auto flex flex-col gap-4">
            <PlaybackSeekBar />

            <div className="flex items-center justify-between px-2">
              <IconButton aria-label={t("player.shuffle")} active={s.shuffle} onClick={s.toggleShuffle}>
                <Shuffle size={18} />
              </IconButton>
              <IconButton aria-label={t("player.previous")} onClick={s.prev}>
                <SkipBack size={22} fill="currentColor" strokeWidth={0} />
              </IconButton>
              <button
                type="button"
                onClick={toggle}
                aria-label={playing ? t("player.pause") : t("player.play")}
                className="grid h-14 w-14 place-items-center rounded-full bg-text-1 text-black shadow-xl transition-transform active:scale-90 cursor-pointer"
              >
                {playing ? (
                  <Pause size={22} fill="currentColor" strokeWidth={0} />
                ) : (
                  <Play size={22} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
                )}
              </button>
              <IconButton aria-label={t("player.next")} onClick={s.next}>
                <SkipForward size={22} fill="currentColor" strokeWidth={0} />
              </IconButton>
              <IconButton
                aria-label={s.loop === "one" ? t("player.loopOne") : t("player.loop")}
                active={s.loop !== "off"}
                onClick={s.cycleLoop}
              >
                {s.loop === "one" ? <Repeat1 size={19} /> : <Repeat size={18} />}
              </IconButton>
            </div>

            <div className="flex items-center justify-between px-6 pt-1 text-text-3">
              {pinButton}
              <button
                type="button"
                aria-label={t("menu.dislikeTrack")}
                onClick={() => void s.dislikeCurrent("track")}
                className="grid h-9 w-9 place-items-center rounded-full hover:text-text-1 active:scale-90 transition-colors cursor-pointer"
              >
                <ThumbsDown size={18} />
              </button>
              <button
                type="button"
                aria-label={liked ? t("menu.unlike") : t("menu.like")}
                onClick={() => void toggleLike(track)}
                className="grid h-9 w-9 place-items-center rounded-full hover:text-text-1 active:scale-90 transition-colors cursor-pointer"
              >
                <Heart
                  size={20}
                  fill={liked ? "currentColor" : "none"}
                  strokeWidth={liked ? 0 : 2}
                  className={cn(liked ? "text-accent fill-accent" : "text-text-3")}
                />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="relative z-10 flex items-center justify-between px-5 pt-4">
            <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-text-3">
              Yoxium — Zen
            </span>
            <IconButton
              aria-label={t("zen.exit")}
              title={t("zen.exit")}
              onClick={() => s.setZen(false)}
              className="h-9 w-9"
            >
              <Minimize2 size={17} />
            </IconButton>
          </div>

          {zenLayout === "lyrics" ? (
            <div className="relative z-10 flex min-h-0 flex-1 flex-col px-6 pb-8">
              <div className="mb-4 text-center">
                <p className="truncate text-lg font-semibold text-text-1">{track.title}</p>
                <p className="truncate text-sm text-text-2">
                  <ArtistLinks track={track} onNavigate={() => s.setZen(false)} className="hover:text-text-1" />
                </p>
              </div>
              <Lyrics progressive={progressive} track={track} className="mx-auto w-full max-w-2xl flex-1" />
              <div className="mx-auto mt-4 w-full max-w-2xl">
                <PlaybackSeekBar />
                <div className="mt-3">{controls}</div>
              </div>
            </div>
          ) : (
            <div className={cn("relative z-10 grid min-h-0 flex-1 gap-6 px-10 pb-8 pt-2", lyricsPosition === "top" || lyricsPosition === "bottom" ? "grid-cols-1 grid-rows-2" : "grid-cols-2")}>

              {/* Lyrics side */}
              <div style={{order: lyricsPosition === "right" || lyricsPosition === "bottom" ? 2 : 0}} className="flex min-h-0 flex-col">
                <h2 className="pb-3 text-[11px] font-semibold uppercase tracking-wider text-text-3">
                  {t("zen.lyrics")}
                </h2>
                <Lyrics progressive={progressive} track={track} className="min-h-0 flex-1" />
              </div>

              {/* Track side */}
              <div className={cn("flex min-h-0 items-center justify-center gap-6", lyricsPosition === "top" || lyricsPosition === "bottom" ? "flex-row [&>div:first-child]:max-w-[30%]" : "flex-col")}>
                {trackInfo}
                <div className="w-full max-w-md">
                  <PlaybackSeekBar />
                  <div className="mt-3">{controls}</div>
                </div>
                {zenLayout === "queue" && s.queue.length > 1 && (
                  <div className="w-full max-w-md min-h-0 flex-1 flex flex-col">
                    <h2 className="pb-2 text-[11px] font-semibold uppercase tracking-wider text-text-3">
                      {t("zen.upNext")}
                    </h2>
                    <div className="min-h-0 overflow-y-auto">
                      <TrackList
                        tracks={s.order.map((i) => s.queue[i]).filter(Boolean)}
                        onPlay={(orderIdx) => s.playQueueIndex(orderIdx)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
