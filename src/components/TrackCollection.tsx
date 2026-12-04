import { useEffect, useRef, useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useAlbums, useToast } from "../lib/albums";
import { moveItem, useTrackReorder } from "../lib/useTrackReorder";
import { usePlayer } from "../lib/player";
import type { Track } from "../lib/types";
import { cn } from "../lib/format";
import { useTrackReveal } from "../lib/useTrackReveal";
import { TrackCard } from "./TrackCard";
import { TrackList } from "./TrackList";

/** List/grid switcher + the matching renderer for a track collection. */
export function TrackViewButtons({ className }: { className?: string }) {
  const { t } = useTranslation();
  const view = useConfig((s) => s.config.trackView);
  const update = useConfig((s) => s.update);
  return <div className={cn("flex h-7 items-center gap-1", className)}>
    {([["list", List], ["grid", LayoutGrid]] as const).map(([mode, Icon]) => <button key={mode} type="button" onClick={() => update({ trackView: mode })} title={t(`common.view.${mode}`)} aria-label={t(`common.view.${mode}`)} aria-pressed={view === mode} className={cn("grid h-7 w-7 place-items-center transition-colors", view === mode ? "text-accent" : "text-text-3 hover:text-text-1")}><Icon size={15}/></button>)}
  </div>;
}

export function TrackCollection({
  tracks,
  onPlay,
  albumId,
  onReorder: onReorderTracks,
  showLiked = false,
  hideViewSwitch = false,
}: {
  tracks: Track[];
  onPlay?: (index: number) => void;
  albumId?: string | null;
  onReorder?: (from: number, to: number) => void;
  showLiked?: boolean;
  hideViewSwitch?: boolean;
}) {
  const { t } = useTranslation();
  const view = useConfig((s) => s.config.trackView);
  const play = (i: number) =>
    onPlay ? onPlay(i) : usePlayer.getState().playQueue(tracks, i);

  const [gridLimit, setGridLimit] = useState(48);
  const gridRef = useTrackReveal(tracks, gridLimit, setGridLimit, 48, view === "grid");
  const gridSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setGridLimit(48);
  }, [tracks]);

  useEffect(() => {
    if (view !== "grid" || gridLimit >= tracks.length) return;
    const el = gridSentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setGridLimit((prev) => Math.min(tracks.length, prev + 48));
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [view, gridLimit, tracks.length]);

  const toast = useToast((s) => s.show);
  const reorder = albumId ? (from: number, to: number) => {
    void useAlbums.getState().reorder(albumId, moveItem(tracks.map((_, i) => i), from, to)).catch(() => toast(t("common.error")));
  } : onReorderTracks;
  const { rootProps, rowProps } = useTrackReorder(reorder, gridRef);

  const displayedGrid = tracks.length > 48 ? tracks.slice(0, gridLimit) : tracks;

  return (
    <div className="flex flex-col gap-3">
      {!hideViewSwitch && <TrackViewButtons className="self-end"/>}
      {view === "grid" ? (
        <>
          <div {...rootProps} ref={gridRef} className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {displayedGrid.map((track, i) => (
              <div key={`${track.provider}:${track.id}:${i}`} data-track-key={`${track.provider}:${track.id}`} tabIndex={-1} {...rowProps(i)}><TrackCard track={track} albumId={albumId} showLiked={showLiked} onPlay={() => play(i)} /></div>
            ))}
          </div>
          {gridLimit < tracks.length && (
            <div ref={gridSentinelRef} className="h-4 w-full" aria-hidden="true" />
          )}
        </>
      ) : (
        <TrackList tracks={tracks} onPlay={onPlay} albumId={albumId} onReorder={reorder} showLiked={showLiked} />
      )}
    </div>
  );
}
