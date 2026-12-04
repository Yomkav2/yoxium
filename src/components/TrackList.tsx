import { useLocalTrack } from "../lib/localTrackMetadata";
import { memo, useEffect, useRef, useState } from "react";
import { GripVertical, Heart, MoreVertical, Pause, Play } from "lucide-react";
import { cn, fmtTime, formatReleaseDate } from "../lib/format";
import { usePlayer } from "../lib/player";
import { useIsMobile } from "../lib/useIsMobile";
import type { Track } from "../lib/types";
import { showTrackMenu } from "./ContextMenu";
import { Cover } from "./Cover";
import { useTrackReveal } from "../lib/useTrackReveal";
import { useTrackReorder } from "../lib/useTrackReorder";
import { ArtistLinks } from "./ArtistLinks";
import { CopyTrackTitleButton } from "./CopyTrackTitleButton";
import { useLikes } from "../lib/likes";

interface TrackRowProps {
  track: Track;
  /** 1-based position in the list; omit to hide the number. */
  index?: number;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  compact?: boolean;
  reorderable?: boolean;
  showLiked?: boolean;
}

export const TrackRow = memo(
  function TrackRow({ track: originalTrack, index, isCurrent, isPlaying, onPlay, onContextMenu, compact = false, reorderable = false, showLiked = false }: TrackRowProps) {
    const track = useLocalTrack(originalTrack);
    const isMobile = useIsMobile();
    const showPause = isCurrent && isPlaying;
  const liked = useLikes((state) => showLiked && Boolean(track.liked || state.isLiked(track)));

    const handleClick = () => {
      if (isCurrent) {
        usePlayer.getState().toggle();
      } else {
        onPlay();
      }
    };

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          if (onContextMenu) onContextMenu(e);
          else showTrackMenu(track, e.clientX, e.clientY);
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && e.key === "Enter") handleClick();
        }}
        style={{ contain: "layout style", touchAction: "manipulation" }}
        className={cn(
          "group grid cursor-pointer grid-cols-[24px_44px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 outline-none transition-[background-color] duration-75 ease-out",
          compact ? "h-11" : "h-14",
          "hover:bg-surface-2 focus-visible:bg-surface-2",
          isCurrent && "bg-surface-2",
        )}
      >
        <span data-track-drag-handle={reorderable ? "" : undefined} title={reorderable ? "Hold and drag to reorder" : undefined} className={cn("relative grid h-8 w-6 place-items-center", reorderable && "cursor-grab active:cursor-grabbing touch-none text-text-3 hover:text-text-1")}>
          {reorderable ? <GripVertical size={16} strokeWidth={1.8} aria-hidden /> : showPause ? (
            <>
              <Pause size={14} className="col-start-1 row-start-1 text-text-1 opacity-0 group-hover:opacity-100 transition-opacity duration-75" />
              <span className="col-start-1 row-start-1 flex h-3.5 items-end gap-[2px] opacity-100 group-hover:opacity-0 transition-opacity duration-75" aria-hidden>
                <span className="w-[3px] animate-pulse rounded-full bg-accent" style={{ height: "60%" }} />
                <span className="w-[3px] animate-pulse rounded-full bg-accent" style={{ height: "100%", animationDelay: "0.2s" }} />
                <span className="w-[3px] animate-pulse rounded-full bg-accent" style={{ height: "75%", animationDelay: "0.4s" }} />
              </span>
            </>
          ) : (
            <>
              {index != null && (
                <span className="col-start-1 row-start-1 text-[13px] tabular-nums text-text-3 opacity-100 group-hover:opacity-0 transition-opacity duration-75">
                  {index}
                </span>
              )}
              <Play size={14} className={cn("col-start-1 row-start-1 text-text-1", index != null ? "opacity-0 group-hover:opacity-100 transition-opacity duration-75" : "")} />
            </>
          )}
        </span>

      <div className="relative">
        <Cover src={track.cover} size={compact ? 34 : 44} track={track} onContextMenu={e=>{e.preventDefault();e.stopPropagation();if(onContextMenu)onContextMenu(e);else showTrackMenu(track,e.clientX,e.clientY);}} />
      </div>

      <span className="min-w-0">
          <span className="group/title flex min-w-0 items-center gap-1.5">
          <span
            className={cn(
              "truncate text-sm font-medium",
              isCurrent ? "text-accent" : "text-text-1",
            )}
          >
            {track.title}
          </span>
            <CopyTrackTitleButton track={track} />
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-text-2">
          <ArtistLinks track={track} albumSuffix={true} />
        </span>
      </span>

      <span className="text-right text-[13px] tabular-nums text-text-2 flex items-center justify-end gap-2 pr-1">
        {liked && <Heart size={13} fill="currentColor" className="shrink-0 text-accent" aria-label="Liked" />}
        {track.releaseDate && (
          <span className="text-xs text-text-3 tabular-nums hidden md:inline" title={track.releaseDate}>
            {formatReleaseDate(track.releaseDate)}
          </span>
        )}
        <span className="text-[12px] sm:text-[13px]">{fmtTime(track.durationMs / 1000)}</span>
        {isMobile && (
          <button
            type="button"
            aria-label="Track options"
            onClick={(e) => {
              e.stopPropagation();
              showTrackMenu(track, e.clientX, e.clientY);
            }}
            className="grid h-9 w-9 place-items-center rounded-lg text-text-3 hover:text-text-1 active:scale-90 transition-colors cursor-pointer"
          >
            <MoreVertical size={16} />
          </button>
        )}
      </span>
    </div>
  );
},
(prev, next) =>
  prev.track.id === next.track.id &&
  prev.track.provider === next.track.provider &&
  prev.track.title === next.track.title &&
  prev.track.cover === next.track.cover &&
  prev.index === next.index &&
  prev.isCurrent === next.isCurrent &&
  prev.isPlaying === next.isPlaying
);

interface TrackListProps {
  tracks: Track[];
  isPlaying?: boolean;
  onPlay?: (index: number) => void;
  albumId?: string | null;
  onReorder?: (from: number, to: number) => void;
  compact?: boolean;
  showLiked?: boolean;
}

/**
 * Renders rows and starts playback as one queue on click.
 * Pass `onPlay` to override (e.g. shuffled contexts).
 */
export function TrackList({ tracks, isPlaying, onPlay, albumId, onReorder, compact = false, showLiked = false }: TrackListProps) {
  const current = usePlayer((s) => {
    const t = s.queue[s.order[s.orderPos]];
    return t ? `${t.provider}:${t.id}` : null;
  });
  const playing = usePlayer((s) => s.playing);
  const [limit, setLimit] = useState(60);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLimit(60);
  }, [tracks]);

  useEffect(() => {
    if (limit >= tracks.length) return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setLimit((prev) => Math.min(tracks.length, prev + 60));
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [limit, tracks.length]);

  const listRef = useTrackReveal(tracks, limit, setLimit, 60);

  const { rootProps, rowProps } = useTrackReorder(onReorder, listRef);
  const displayed = tracks.length > 60 ? tracks.slice(0, limit) : tracks;

  return (
    <div {...rootProps} ref={listRef} className="flex flex-col gap-0.5">
      {displayed.map((track, i) => (
        <div key={`${track.provider}:${track.id}:${i}`} data-track-key={`${track.provider}:${track.id}`} tabIndex={-1} {...rowProps(i)}>
        <TrackRow
          track={track}
          index={i + 1}
          isCurrent={current === `${track.provider}:${track.id}`}
          isPlaying={isPlaying ?? playing}
          onPlay={() => (onPlay ? onPlay(i) : usePlayer.getState().playQueue(tracks, i))}
          compact={compact}
          onContextMenu={albumId ? (e) => showTrackMenu(track, e.clientX, e.clientY, albumId) : undefined}
          reorderable={Boolean(onReorder)}
          showLiked={showLiked}
        />
        </div>
      ))}
      {limit < tracks.length && <div ref={sentinelRef} className="h-4 w-full" aria-hidden="true" />}
    </div>
  );
}
