import { memo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/format";
import { activeLyricIndex } from "../lib/lyricsData";
import { useLyrics } from "../lib/lyrics";
import { usePlayer } from "../lib/player";
import type { Track } from "../lib/types";
import { CenteredSpinner } from "./Spinner";

interface LyricLineProps {
  text: string;
  time: number;
  isActive: boolean;
  isSynced: boolean;
  fontSize: number;
  onSeek: (time: number) => void;
  activeRef?: React.Ref<HTMLButtonElement>;
}

const LyricLine = memo(function LyricLine({
  text,
  time,
  isActive,
  isSynced,
  fontSize,
  onSeek,
  activeRef,
}: LyricLineProps) {
  return (
    <button
      ref={isActive ? activeRef : undefined}
      onClick={() => isSynced && onSeek(time)}
      className={cn(
        "w-full text-left font-semibold leading-snug transition-all duration-200",
        isSynced
          ? isActive
            ? "text-text-1 font-bold scale-[1.015] origin-left"
            : "text-text-3 hover:text-text-2 opacity-50 hover:opacity-90"
          : "text-text-2",
        "py-1.5",
        isSynced && "cursor-pointer",
      )}
      style={{ fontSize: isSynced ? fontSize : Math.round(fontSize * 0.72) }}
    >
      {text || "\u00A0"}
    </button>
  );
});

interface LyricsProps {
  track: Track | null;
  /** Extra classes for the scroll container. */
  className?: string;
  progressive?: boolean;
  fontSize?: number;
}

/**
 * Synced lyrics with autoscroll and click-to-seek. Falls back to a plain
 * scrollable text when the source has no timestamps. Pauses autoscroll for a
 * few seconds when the user scrolls manually.
 */
export const Lyrics = memo(function Lyrics({ track, className, progressive = false, fontSize = 24 }: LyricsProps) {
  const { t } = useTranslation();
  const { lyrics, loading } = useLyrics(track);
  const activeIndex = usePlayer((s) => activeLyricIndex(lyrics, s.position));
  const seek = usePlayer((s) => s.seek);

  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const suppressUntil = useRef(0);

  // Autoscroll to the active line.
  useEffect(() => {
    if (activeIndex < 0) return;
    if (Date.now() < suppressUntil.current) return;
    activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeIndex]);

  if (loading) {
    return (
      <div className={cn("grid place-items-center", className)}>
        <CenteredSpinner />
      </div>
    );
  }

  if (!lyrics || lyrics.lines.length === 0) {
    return (
      <div className={cn("grid place-items-center", className)}>
        <p className="max-w-xs text-center text-sm leading-relaxed text-text-3">
          {t("zen.noLyrics")}
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onWheel={() => {
        suppressUntil.current = Date.now() + 3500;
      }}
      onTouchMove={() => {
        suppressUntil.current = Date.now() + 3500;
      }}
      className={cn("overflow-y-auto scroll-smooth px-4", className)}
    >
      <div className="flex min-h-full flex-col justify-center py-[33vh] first:pt-0">
        {!lyrics.synced && (
          <div className="mb-6 flex justify-center">
            <span className="rounded-full bg-surface-2 px-3.5 py-1 text-xs font-medium text-text-3 border border-white/5">
              {t("zen.unsynced", "Lyrics are not synchronized")}
            </span>
          </div>
        )}
        {lyrics.lines.map((line, i) => progressive && lyrics.synced && i > activeIndex ? null : (
          <LyricLine
            key={`${line.time}:${i}`}
            text={line.text}
            time={line.time}
            isActive={i === activeIndex}
            isSynced={lyrics.synced}
            fontSize={fontSize}
            onSeek={seek}
            activeRef={activeRef}
          />
        ))}
      </div>
    </div>
  );
});
