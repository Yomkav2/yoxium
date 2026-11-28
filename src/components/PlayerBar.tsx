import { CompactPlayerBar } from "./CompactPlayerBar";
import {
  Eye,
  Heart,
  ListMusic,
  Maximize2,
  Pause,
  Pin,
  PictureInPicture2,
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
import { cn } from "../lib/format";
import { inTauri, ipc } from "../lib/ipc";
import { useConfig } from "../lib/config";
import { useLikes } from "../lib/likes";
import { usePinned } from "../lib/pinned";
import { currentTrack, usePlayer } from "../lib/player";
import { Cover } from "./Cover";
import { IconButton } from "./IconButton";
import { ProviderBadge } from "./ProviderBadge";
import { PlaybackSeekBar } from "./PlaybackSeekBar";
import { useShallow } from "zustand/react/shallow";
import { VolumeIcon, VolumeSlider } from "./VolumeSlider";
import { ArtistLinks } from "./ArtistLinks";
import { showTrackMenu } from "./ContextMenu";
import { CoverHoverCard } from "./CoverHoverCard";
import { SleepTimerMenu } from "./SleepTimerMenu";
import { CopyTrackTitleButton } from "./CopyTrackTitleButton";
import { revealTrack } from "../lib/trackReveal";
import { useQueueDrawer } from "../lib/queueDrawer";
import { useEqualizerModal } from "../lib/equalizerModal";

function PlayButton() {
  const { t } = useTranslation();
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const hasTrack = usePlayer((s) => s.orderPos >= 0);
  const toggle = usePlayer((s) => s.toggle);

  return (
    <button
      onClick={toggle}
      aria-label={playing ? t("player.pause") : t("player.play")}
      disabled={!hasTrack}
      className={cn(
        "grid h-9 w-9 place-items-center rounded-full raised transition-all",
        "bg-text-1 text-black hover:scale-[1.04]",
        "disabled:cursor-default disabled:bg-surface-3 disabled:text-text-3 disabled:hover:scale-100",
      )}
    >
      {loading ? (
        <span className="h-4 w-4 rounded-full border-2 border-black/25 border-t-black spinner" />
      ) : playing ? (
        <Pause size={16} fill="currentColor" strokeWidth={0} />
      ) : (
        <Play size={16} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
      )}
    </button>
  );
}

export function PlayerBar() {
  const { t } = useTranslation();
  const s = usePlayer(useShallow(state => ({ track: currentTrack(state), playing: state.playing, loop: state.loop, shuffle: state.shuffle, volume: state.volume, muted: state.muted, next: state.next, prev: state.prev, toggle: state.toggle, setVolume: state.setVolume, setZen: state.setZen, toggleMute: state.toggleMute, toggleShuffle: state.toggleShuffle, cycleLoop: state.cycleLoop, dislikeCurrent: state.dislikeCurrent, loading: state.loading, orderPos: state.orderPos })));
  const track = s.track;
  const liked = useLikes((store) => Boolean(store.loaded && track && store.isLiked(track)));
  const toggleLike = useLikes((store) => store.toggle);
  const pinned = usePinned((store) => Boolean(track && store.isPinned(track)));
  const togglePinned = usePinned((store) => store.toggle);
  const equalizerEnabled = useConfig((c) => c.config.equalizerEnabled === true);
  const queueOpen = useQueueDrawer((st) => st.open);
  const eqOpen = useEqualizerModal((st) => st.open);
  const position = useConfig(c => c.config.playerBarPosition ?? "bottom");
  if (position === "left" || position === "right" || position === "floating") return <CompactPlayerBar floating={position === "floating"}/>;

  return (
    <footer className={cn(position === "top" && "border-t-0 border-b", "relative z-20 grid h-[84px] shrink-0 grid-cols-[minmax(200px,1fr)_minmax(0,2.2fr)_minmax(180px,1fr)] items-center gap-4 border-t border-line glass-surface bg-surface-1/75 backdrop-blur-xl px-4")}>
      {/* Left: track info + Like button */}
      <div className="flex min-w-0 items-center gap-3">
        <div
          role="button"
          tabIndex={0}
          title={t("player.zen")}
          onClick={() => track && s.setZen(true)}
          onContextMenu={(e) => {
            if (track) {
              e.preventDefault();
              e.stopPropagation();
              showTrackMenu(track, e.clientX, e.clientY, null, e.currentTarget.getBoundingClientRect().top);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && track) s.setZen(true);
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg p-1 -m-1 outline-none hover:bg-surface-2/60"
        >
          <CoverHoverCard track={track}>
            <div
              className="relative group shrink-0 cursor-pointer"
              title={t("menu.viewCover", "View cover")}
            >
              <Cover src={track?.cover} size={52} track={track} />
              {track?.cover && (
                <div className="absolute inset-0 grid place-items-center rounded-md bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Maximize2 size={16} className="text-white drop-shadow" />
                </div>
              )}
            </div>
          </CoverHoverCard>
          <div className="min-w-0 flex-1">
            {track ? (
              <>
                <div className="flex min-w-0 items-center gap-1"><span className="truncate text-sm font-medium text-text-1">{track.title}</span><CopyTrackTitleButton track={track} alwaysVisible/></div>
                <div className="mt-0.5 flex items-center gap-2 truncate text-xs text-text-2">
                  <ArtistLinks track={track} className="truncate" />
                  <ProviderBadge provider={track.provider} />
                </div>
              </>
            ) : (
              <div className="text-sm text-text-3">{t("player.nowPlaying")}</div>
            )}
          </div>
        </div>

        {track && (
          <div className="flex items-center gap-0.5 shrink-0">
            <IconButton
              aria-label={t("tracks.revealCurrent")}
              title={t("tracks.revealCurrent")}
              onClick={() => {
                if (!revealTrack(`${track.provider}:${track.id}`)) useQueueDrawer.getState().showCurrent();
              }}
            ><Eye size={16} /></IconButton>
            <IconButton
              aria-label={t("menu.dislikeTrack")}
              title={t("menu.dislikeTrack")}
              onClick={(e) => {
                e.stopPropagation();
                void s.dislikeCurrent("track");
              }}
              className="shrink-0 text-text-3 hover:text-text-1"
            >
              <ThumbsDown size={16} />
            </IconButton>
            <IconButton aria-label={pinned ? t("menu.unpin") : t("menu.pin")} title={pinned ? t("menu.unpin") : t("menu.pin")} active={pinned} onClick={() => track && void togglePinned(track)}><Pin size={16} fill={pinned ? "currentColor" : "none"}/></IconButton>
            <button
              type="button"
              aria-label={liked ? t("menu.unlike") : t("menu.like")}
              title={liked ? t("menu.unlike") : t("menu.like")}
              onClick={(e) => {
                e.stopPropagation();
                void toggleLike(track);
              }}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-surface-2"
            >
              <Heart
                size={17}
                fill={liked ? "currentColor" : "none"}
                strokeWidth={liked ? 0 : 2}
                className={cn(
                  "transition-transform duration-150 active:scale-75",
                  liked ? "text-accent fill-accent" : "text-text-3 hover:text-text-1",
                )}
              />
            </button>
          </div>
        )}
      </div>

      {/* Center: transport + progress */}
      <div className="flex min-w-0 flex-col items-center gap-1">
        <div className="flex items-center gap-1.5">
          <IconButton
            aria-label={t("player.shuffle")}
            title={t("player.shuffle")}
            active={s.shuffle}
            onClick={s.toggleShuffle}
          >
            <Shuffle size={16} />
          </IconButton>
          <IconButton aria-label={t("player.previous")} title={t("player.previous")} onClick={s.prev} disabled={s.orderPos < 0}>
            <SkipBack size={17} fill="currentColor" strokeWidth={0} />
          </IconButton>
          <PlayButton />
          <IconButton aria-label={t("player.next")} title={t("player.next")} onClick={s.next} disabled={s.orderPos < 0}>
            <SkipForward size={17} fill="currentColor" strokeWidth={0} />
          </IconButton>
          <IconButton
            aria-label={s.loop === "one" ? t("player.loopOne") : t("player.loop")}
            title={s.loop === "one" ? t("player.loopOne") : t("player.loop")}
            active={s.loop !== "off"}
            onClick={s.cycleLoop}
          >
            {s.loop === "one" ? <Repeat1 size={17} /> : <Repeat size={16} />}
          </IconButton>
        </div>
        <PlaybackSeekBar
          className="max-w-xl"
        />
      </div>

      {/* Right: queue + equalizer + sleep timer + mini-player + volume */}
      <div className="flex items-center justify-end gap-1.5 sm:gap-2">
        <IconButton
          aria-label={t("player.queue", "Queue")}
          title={t("player.queue", "Queue")}
          active={queueOpen}
          onClick={useQueueDrawer.getState().toggle}
          className="text-text-3 hover:text-text-1"
        >
          <ListMusic size={17} />
        </IconButton>
        {equalizerEnabled && (
          <IconButton
            aria-label={t("eq.title", "Equalizer")}
            title={t("eq.title", "Equalizer")}
            active={eqOpen}
            onClick={useEqualizerModal.getState().toggle}
            className="text-text-3 hover:text-text-1"
          >
            <SlidersHorizontal size={17} />
          </IconButton>
        )}
        <SleepTimerMenu />
        {inTauri && (
          <IconButton
            aria-label="Mini Player"
            title="Mini Player (always on top)"
            onClick={() => void ipc("open_mini_player")}
            className="text-text-3 hover:text-text-1"
          >
            <PictureInPicture2 size={17} />
          </IconButton>
        )}
        <IconButton
          aria-label={s.muted ? t("player.volume") : t("player.mute")}
          title={s.muted ? t("player.volume") : t("player.mute")}
          onClick={s.toggleMute}
        >
          <VolumeIcon volume={s.volume} muted={s.muted} />
        </IconButton>
        <VolumeSlider volume={s.volume} muted={s.muted} onVolume={s.setVolume} />
      </div>
    </footer>
  );
}
