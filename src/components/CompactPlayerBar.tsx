import { useLayoutEffect, useRef } from "react";
import {
  GripHorizontal,
  Heart,
  ListMusic,
  Maximize2,
  Pause,
  Pin,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  ThumbsDown,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useConfig } from "../lib/config";
import { currentTrack, usePlayer } from "../lib/player";
import { useLikes } from "../lib/likes";
import { usePinned } from "../lib/pinned";
import { useQueueDrawer } from "../lib/queueDrawer";
import { useEqualizerModal } from "../lib/equalizerModal";
import { cn } from "../lib/format";
import { Cover } from "./Cover";
import { CoverHoverCard } from "./CoverHoverCard";
import { IconButton } from "./IconButton";
import { PlaybackSeekBar } from "./PlaybackSeekBar";
import { HoverVolumeSlider } from "./HoverVolumeSlider";
import { showTrackMenu } from "./ContextMenu";
import { SleepTimerMenu } from "./SleepTimerMenu";
import { playerPoint } from "../lib/playerLayout";
import { CopyTrackTitleButton } from "./CopyTrackTitleButton";
export function CompactPlayerBar({ floating }: { floating: boolean }) {
  const { t } = useTranslation();
  const s = usePlayer(
    useShallow((s) => ({
      track: currentTrack(s),
      playing: s.playing,
      loading: s.loading,
      shuffle: s.shuffle,
      loop: s.loop,
      volume: s.volume,
      muted: s.muted,
      wave: !!s.wave,
    })),
  );
  const track = s.track,
    actions = usePlayer.getState();
  const liked = useLikes((store) => !!track && store.isLiked(track));
  const pinned = usePinned((store) => !!track && store.isPinned(track));
  const config = useConfig(
    useShallow((s) => ({
      x: s.config.playerBarX ?? 0.5,
      y: s.config.playerBarY ?? 0.78,
      position: s.config.playerBarPosition,
      eq: s.config.equalizerEnabled,
    })),
  );
  const root = useRef<HTMLElement>(null),
    drag = useRef<{ x: number; y: number; left: number; top: number } | null>(
      null,
    );
  useLayoutEffect(() => {
    drag.current = null;
    if (!floating) {
      root.current?.style.removeProperty("left");
      root.current?.style.removeProperty("top");
      return;
    }
    const place = () => {
      if (!root.current) return;
      const p = playerPoint(
        config.x,
        config.y,
        innerWidth,
        innerHeight,
        root.current.offsetWidth,
      );
      root.current.style.left = p.x + "px";
      root.current.style.top = p.y + "px";
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [floating, config.x, config.y, config.position]);
  const commit = () => {
    const el = root.current;
    if (!floating || !el || !Number.isFinite(parseFloat(el.style.left)) || !Number.isFinite(parseFloat(el.style.top))) return;
    useConfig
      .getState()
      .update({
        playerBarX:
          parseFloat(el.style.left) / Math.max(1, innerWidth - el.offsetWidth),
        playerBarY: parseFloat(el.style.top) / Math.max(1, innerHeight - 200),
      });
  };
  return (
    <footer
      ref={root}
      aria-label={t("player.nowPlaying")}
      className={cn(
        "group/player glass-surface bg-surface-1/90 backdrop-blur-xl border border-line p-3",
        floating
          ? "fixed z-30 w-[360px] max-w-[calc(100vw-16px)] rounded-2xl shadow-xl"
          : "relative z-20 flex min-h-0 w-[200px] shrink-0 flex-col overflow-y-auto justify-center gap-3 border-y-0",
      )}
    >
      {floating && (
        <button
          type="button"
          aria-label={t("settings.movePlayer")}
          title={t("settings.movePlayer")}
          className="absolute -top-0.5 left-1/2 -translate-x-1/2 touch-none cursor-grab text-text-3 active:cursor-grabbing"
          onPointerDown={(e) => {
            if (e.button !== 0 || !root.current) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              left: parseFloat(root.current.style.left),
              top: parseFloat(root.current.style.top),
            };
          }}
          onPointerMove={(e) => {
            const d = drag.current,
              el = root.current;
            if (!d || !el) return;
            el.style.left =
              Math.max(
                8,
                Math.min(
                  innerWidth - el.offsetWidth - 8,
                  d.left + e.clientX - d.x,
                ),
              ) + "px";
            el.style.top =
              Math.max(
                48,
                Math.min(innerHeight - 200, d.top + e.clientY - d.y),
              ) + "px";
          }}
          onPointerUp={(e) => {
            if (!drag.current) return;
            drag.current = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              e.currentTarget.releasePointerCapture(e.pointerId);
            commit();
          }}
          onPointerCancel={() => {
            drag.current = null;
            commit();
          }}
          onKeyDown={(e) => {
            if (
              !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                e.key,
              ) ||
              !root.current
            )
              return;
            e.preventDefault();
            const el = root.current;
            el.style.left =
              Math.max(
                8,
                Math.min(
                  innerWidth - el.offsetWidth - 8,
                  parseFloat(el.style.left) +
                    (e.key === "ArrowRight"
                      ? 10
                      : e.key === "ArrowLeft"
                        ? -10
                        : 0),
                ),
              ) + "px";
            el.style.top =
              Math.max(
                48,
                Math.min(
                  innerHeight - 200,
                  parseFloat(el.style.top) +
                    (e.key === "ArrowDown"
                      ? 10
                      : e.key === "ArrowUp"
                        ? -10
                        : 0),
                ),
              ) + "px";
            commit();
          }}
        >
          <GripHorizontal size={16} />
        </button>
      )}
      <div
        className={cn(
          "flex min-w-0 items-center gap-3",
          !floating && "flex-col text-center",
        )}
      >
        <CoverHoverCard track={track}>
        <div
          title={t("menu.viewCover")}
          onContextMenu={(e) => {
            if (track) {
              e.preventDefault();
              showTrackMenu(track, e.clientX, e.clientY);
            }
          }}
          className="shrink-0 rounded-lg cursor-pointer"
        >
          <Cover src={track?.cover} track={track} size={floating ? 36 : 112} />
        </div>
        </CoverHoverCard>
        <div
          className="min-w-0 flex-1"
          onContextMenu={(e) => {
            if (track) {
              e.preventDefault();
              showTrackMenu(track, e.clientX, e.clientY);
            }
          }}
        >
          <div className="flex min-w-0 items-center gap-1"><p className="truncate text-sm font-semibold">{track?.title ?? t("player.nowPlaying")}</p>{track && <CopyTrackTitleButton track={track} alwaysVisible/>}</div>
          <p className="truncate text-xs text-text-3">
            {track?.artist ?? "Yoxium"}
          </p>
        </div>
        {floating && (
          <IconButton
            aria-label={t(s.playing ? "player.pause" : "player.play")}
            onClick={actions.toggle}
            disabled={!track}
          >
            {s.playing ? <Pause size={17} /> : <Play size={17} />}
          </IconButton>
        )}
      </div>
      <div
        className={cn(
          "flex flex-col gap-2",
          floating &&
            "max-h-0 overflow-hidden opacity-0 transition-[max-height,opacity] duration-200 group-hover/player:max-h-40 group-hover/player:opacity-100 group-hover/player:overflow-visible group-focus-within/player:max-h-40 group-focus-within/player:opacity-100 group-focus-within/player:overflow-visible motion-reduce:transition-none",
        )}
      >
        <PlaybackSeekBar className="mt-2 w-full" />
        <div className="flex items-center justify-center gap-1">
          <IconButton
            aria-label={t("player.shuffle")}
            active={s.shuffle}
            onClick={actions.toggleShuffle}
          >
            <Shuffle size={15} />
          </IconButton>
          <IconButton
            aria-label={t("player.previous")}
            disabled={!track}
            onClick={actions.prev}
          >
            <SkipBack size={17} />
          </IconButton>
          <button
            type="button"
            aria-label={t(s.playing ? "player.pause" : "player.play")}
            disabled={!track}
            onClick={actions.toggle}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-text-1 text-black disabled:opacity-40"
          >
            {s.loading ? (
              <span className="h-4 w-4 rounded-full border-2 border-black/25 border-t-black spinner" />
            ) : s.playing ? (
              <Pause size={17} />
            ) : (
              <Play size={17} />
            )}
          </button>
          <IconButton
            aria-label={t("player.next")}
            disabled={!track}
            onClick={actions.next}
          >
            <SkipForward size={17} />
          </IconButton>
          <IconButton
            aria-label={t("player.loop")}
            active={s.loop !== "off"}
            onClick={actions.cycleLoop}
          >
            {s.loop === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </IconButton>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-0.5">
          <IconButton
            aria-label={t(liked ? "menu.unlike" : "menu.like")}
            active={liked}
            disabled={!track}
            onClick={() => {
              if (track) void useLikes.getState().toggle(track);
            }}
          >
            <Heart size={16} fill={liked ? "currentColor" : "none"} />
          </IconButton>
          <IconButton aria-label={t(pinned ? "menu.unpin" : "menu.pin")} active={pinned} disabled={!track} onClick={() => { if (track) void usePinned.getState().toggle(track); }}><Pin size={16} fill={pinned ? "currentColor" : "none"}/></IconButton>
          {s.wave && (
            <IconButton
              aria-label={t("menu.dislikeTrack")}
              onClick={() => void actions.dislikeCurrent("track")}
            >
              <ThumbsDown size={16} />
            </IconButton>
          )}
          <IconButton
            aria-label={t("player.queue")}
            onClick={useQueueDrawer.getState().toggle}
          >
            <ListMusic size={16} />
          </IconButton>
          {config.eq && (
            <IconButton
              aria-label={t("eq.title")}
              onClick={useEqualizerModal.getState().toggle}
            >
              <SlidersHorizontal size={16} />
            </IconButton>
          )}
          <IconButton
            aria-label={t("player.zen")}
            disabled={!track}
            onClick={() => actions.setZen(true)}
          >
            <Maximize2 size={16} />
          </IconButton>
          <SleepTimerMenu />
          <HoverVolumeSlider
            volume={s.volume}
            muted={s.muted}
            onVolume={actions.setVolume}
            onToggleMute={actions.toggleMute}
          />
        </div>
      </div>
    </footer>
  );
}
