import { useEffect, useRef, useState } from "react";
import { clamp, cn } from "../lib/format";
import { VolumeIcon } from "./VolumeSlider";

interface HoverVolumeSliderProps {
  volume: number;
  muted: boolean;
  onVolume: (v: number) => void;
  onToggleMute: () => void;
  className?: string;
  iconSize?: number;
  compact?: boolean;
}

export function HoverVolumeSlider({
  volume,
  muted,
  onVolume,
  onToggleMute,
  className,
  compact = false,
}: HoverVolumeSliderProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const insideRef = useRef(false);

  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelHide = () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  const show = () => { insideRef.current = true; cancelHide(); setIsHovered(true); };
  const hide = () => {
    insideRef.current = false;
    cancelHide();
    hideTimer.current = setTimeout(() => { if (!draggingRef.current && !insideRef.current) setIsHovered(false); }, 450);
  };
  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const shown = muted ? 0 : volume;
  const pct = clamp(shown, 0, 1);

  const updateFromY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // 0 at bottom, 1 at top
    const frac = clamp(1 - (clientY - rect.top) / rect.height, 0, 1);
    onVolume(frac);
  };

  const handlePointerMove = (clientY: number) => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      updateFromY(clientY);
      rafRef.current = null;
    });
  };

  return (
    <div
      className={cn("relative inline-flex items-center justify-center", className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onWheel={(e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        onVolume(clamp(volume + delta, 0, 1));
      }}
    >
      {/* Trigger button */}
      <button
        type="button"
        onClick={onToggleMute}
        title={muted ? "Unmute" : `Volume ${Math.round(volume * 100)}%`}
        className="grid h-7 w-7 place-items-center rounded-lg text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1 active:scale-95"
      >
        <VolumeIcon volume={volume} muted={muted} />
      </button>

      {/* Floating Vertical Slider Popover */}
      {(isHovered || isDragging) && (
        <div
          className="absolute bottom-full left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 rounded-xl border border-white/10 floating-surface px-2.5 py-3 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
          onMouseEnter={show}
          onMouseLeave={hide}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[10px] font-semibold tabular-nums text-text-2">
            {Math.round(shown * 100)}%
          </span>

          <div
            ref={trackRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              cancelHide();
              draggingRef.current = true;
              setIsDragging(true);
              updateFromY(e.clientY);
            }}
            onPointerMove={(e) => {
              if (isDragging) handlePointerMove(e.clientY);
            }}
            onPointerUp={(e) => {
              updateFromY(e.clientY);
              if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
              }
              draggingRef.current = false;
              setIsDragging(false);
              if (!insideRef.current) hide();
            }}
            onPointerCancel={() => {
              if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
              }
              draggingRef.current = false;
              setIsDragging(false);
              if (!insideRef.current) hide();
            }}
            className={cn("relative flex w-4 cursor-pointer items-center justify-center py-1", compact ? "h-16" : "h-24")}
          >
            {/* Background rail */}
            <div className="relative h-full w-1.5 overflow-hidden rounded-full bg-surface-3">
              {/* Fill */}
              <div
                className="absolute bottom-0 inset-x-0 rounded-full bg-accent transition-all duration-75"
                style={{ height: `${pct * 100}%` }}
              />
            </div>

            {/* Thumb */}
            <div
              className="absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 rounded-full border border-white/20 bg-text-1 shadow-md transition-transform"
              style={{ bottom: `${pct * 100}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
