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
export function TrackCollection({
  tracks,
  onPlay,
  albumId,
}: {
  tracks: Track[];
  onPlay?: (index: number) => void;
  albumId?: string | null;
}) {
  const { t } = useTranslation();
  const view = useConfig((s) => s.config.trackView);
  const update = useConfig((s) => s.update);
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
  } : undefined;
  const { rootProps, rowProps } = useTrackReorder(reorder);

  const displayedGrid = tracks.length > 48 ? tracks.slice(0, gridLimit) : tracks;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-end gap-1">
        {(
          [
            ["list", List],
            ["grid", LayoutGrid],
          ] as const
        ).map(([mode, Icon]) => (
          <button
            key={mode}
            onClick={() => update({ trackView: mode })}
            title={t(`common.view.${mode}`)}
            aria-label={t(`common.view.${mode}`)}
            className={cn(
              "grid h-8 w-9 place-items-center rounded-lg raised transition-colors",
              view === mode
                ? "bg-text-1 text-black"
                : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
            )}
          >
            <Icon size={15} />
          </button>
        ))}
      </div>
      {view === "grid" ? (
        <>
          <div {...rootProps} ref={gridRef} className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {displayedGrid.map((track, i) => (
              <div key={`${track.provider}:${track.id}:${i}`} data-track-key={`${track.provider}:${track.id}`} tabIndex={-1} {...rowProps(i)}><TrackCard track={track} albumId={albumId} onPlay={() => play(i)} /></div>
            ))}
          </div>
          {gridLimit < tracks.length && (
            <div ref={gridSentinelRef} className="h-4 w-full" aria-hidden="true" />
          )}
        </>
      ) : (
        <TrackList tracks={tracks} onPlay={onPlay} albumId={albumId} onReorder={reorder} />
      )}
    </div>
  );
}
