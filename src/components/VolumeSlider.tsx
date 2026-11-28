import { useRef, useState } from "react";
import { Volume1, Volume2, VolumeX } from "lucide-react";
import { clamp, cn } from "../lib/format";

interface VolumeSliderProps {
  volume: number;
  muted: boolean;
  onVolume: (v: number) => void;
}

export function VolumeSlider({ volume, muted, onVolume }: VolumeSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const [drag, setDrag] = useState(false);
  const shown = muted ? 0 : volume;
  const pct = clamp(shown, 0, 1);

  const posFromEvent = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return clamp((clientX - rect.left) / rect.width, 0, 1);
  };

  const handlePointerMove = (clientX: number) => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      onVolume(posFromEvent(clientX));
      rafRef.current = null;
    });
  };

  return (
    <div
      ref={trackRef}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(true);
        onVolume(posFromEvent(e.clientX));
      }}
      onPointerMove={(e) => {
        if (drag) handlePointerMove(e.clientX);
      }}
      onPointerUp={() => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        setDrag(false);
      }}
      onPointerCancel={() => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        setDrag(false);
      }}
      onWheel={(e) => {
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        onVolume(clamp(volume + delta, 0, 1));
      }}
      className="group relative flex h-4 w-24 cursor-pointer items-center"
    >
      <div className="h-1 w-full overflow-hidden rounded-full bg-surface-3 transition-all group-hover:h-1.5">
        <div className="h-full rounded-full bg-text-2 transition-colors group-hover:bg-text-1" style={{ width: `${pct * 100}%` }} />
      </div>
      <div
        className={cn(
          "absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text-1 shadow transition-opacity",
          drag ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
        style={{ left: `${pct * 100}%` }}
      />
    </div>
  );
}

export function VolumeIcon({ volume, muted }: { volume: number; muted: boolean }) {
  if (muted || volume === 0) return <VolumeX size={17} />;
  if (volume < 0.5) return <Volume1 size={17} />;
  return <Volume2 size={17} />;
}
