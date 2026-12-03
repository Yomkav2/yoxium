import { useLocalTrack } from "../lib/localTrackMetadata";
import { memo } from "react";
import { Heart, Pause, Play } from "lucide-react";
import type { Track } from "../lib/types";
import { showTrackMenu } from "./ContextMenu";
import { Cover } from "./Cover";
import { ProviderBadge } from "./ProviderBadge";
import { ArtistLinks } from "./ArtistLinks";
import { usePlayer } from "../lib/player";
import { formatReleaseDate } from "../lib/format";
import { CopyTrackTitleButton } from "./CopyTrackTitleButton";
import { useLikes } from "../lib/likes";

interface TrackCardProps {
  track: Track;
  onPlay: () => void;
  albumId?: string|null;
  showLiked?: boolean;
}

/** Square cover card (grid view); right-click opens the track menu. */
export const TrackCard = memo(
  function TrackCard({ track: originalTrack, onPlay, albumId, showLiked = false }: TrackCardProps) {
    const track = useLocalTrack(originalTrack);
    const current = usePlayer((s) => {
      const t = s.queue[s.order[s.orderPos]];
      return t ? `${t.provider}:${t.id}` : null;
    });
    const playing = usePlayer((s) => s.playing);
    const liked = useLikes((s) => showLiked && Boolean(track.liked || s.isLiked(track)));
    const isCurrent = current === `${track.provider}:${track.id}`;
    const showPause = isCurrent && playing;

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
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault(); handleClick();
          }
        }}
        onClick={handleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          showTrackMenu(track, e.clientX, e.clientY, albumId);
        }}
        style={{ contain: "layout style" }}
        className="group flex w-full flex-col gap-3 rounded-md border border-white/10 bg-surface-1 p-3 text-left transition-colors duration-100 hover:border-accent/40 hover:bg-accent/[0.04] cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent/50"
      >
        <div className="relative">
          <Cover src={track.cover} rounded="rounded-lg" track={track} onContextMenu={e=>{e.preventDefault();e.stopPropagation();showTrackMenu(track,e.clientX,e.clientY,albumId);}} className="aspect-square h-auto w-full" />
          {liked && <Heart size={17} fill="currentColor" className="absolute bottom-2 left-2 z-10 text-accent drop-shadow" aria-label="Liked" />}
          <ProviderBadge
            provider={track.provider}
            className="absolute top-2 left-2 z-10 bg-black/75 shadow-sm"
          />
          <span
            className={`absolute bottom-2 right-2 grid h-9 w-9 translate-y-1 place-items-center rounded-full bg-text-1 text-black shadow-lg transition-[transform,opacity] duration-150 ${
              showPause
                ? "opacity-100 translate-y-0"
                : "opacity-0 group-hover:translate-y-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto"
            }`}
          >
            {showPause ? (
              <Pause size={15} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={15} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
            )}
          </span>
        </div>
        <span className="min-w-0">
          <span className="group/title flex items-center gap-1.5">
            <span className={`min-w-0 flex-1 truncate text-sm font-medium ${isCurrent ? "text-accent" : "text-text-1"}`}>
              {track.title}
            </span>
            <CopyTrackTitleButton track={track} />
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-1 text-[13px] text-text-2">
            <span className="truncate">
              <ArtistLinks track={track} />
            </span>
            {track.releaseDate && (
              <span className="text-[11px] text-text-3 shrink-0 tabular-nums">
                {formatReleaseDate(track.releaseDate)}
              </span>
            )}
          </span>
        </span>
      </div>
    );
  },
  (prev, next) =>
    prev.track.id === next.track.id &&
    prev.track.provider === next.track.provider &&
    prev.track.title === next.track.title &&
    prev.track.cover === next.track.cover &&
    prev.albumId === next.albumId
);
