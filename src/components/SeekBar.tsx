import { useRef, useState } from "react";
import { clamp, cn, fmtTime } from "../lib/format";

interface SeekBarProps {
  position: number;
  duration: number;
  onSeek: (sec: number) => void;
  className?: string;
  /** Hide the numeric labels (used inside the Zen overlay). */
  times?: boolean;
}

/** Draggable progress bar; seek fires on pointer-up, preview while dragging. */
export function SeekBar({ position, duration, onSeek, className, times = true }: SeekBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const value = drag ?? position;
  const pct = duration > 0 ? clamp(value / duration, 0, 1) : 0;

  const posFromEvent = (clientX: number): number => {
    const el = trackRef.current;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    return clamp((clientX - rect.left) / rect.width, 0, 1) * duration;
  };

  const handlePointerMove = (clientX: number) => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      setDrag(posFromEvent(clientX));
      rafRef.current = null;
    });
  };

  return (
    <div className={cn("flex w-full items-center gap-2", className)}>
      {times && (
        <span className="w-10 text-right text-[11px] tabular-nums text-text-2">
          {fmtTime(value)}
        </span>
      )}
      <div
        ref={trackRef}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(value)}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(posFromEvent(e.clientX));
        }}
        onPointerMove={(e) => {
          if (drag != null) handlePointerMove(e.clientX);
        }}
        onPointerUp={() => {
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          if (drag != null) onSeek(drag);
          setDrag(null);
        }}
        onPointerCancel={() => {
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          setDrag(null);
        }}
        className="group relative flex h-4 flex-1 cursor-pointer touch-none items-center"
      >
        <div className="h-1 w-full overflow-hidden rounded-full bg-surface-3 transition-all group-hover:h-1.5">
          <div
            className="h-full rounded-full bg-text-1 transition-colors group-hover:bg-accent"
            style={{ width: `${pct * 100}%` }}
          />
        </div>
        <div
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text-1 opacity-0 shadow transition-opacity group-hover:opacity-100"
          style={{ left: `${pct * 100}%` }}
        />
      </div>
      {times && (
        <span className="w-10 text-[11px] tabular-nums text-text-2">
          {fmtTime(duration)}
        </span>
      )}
    </div>
  );
}
