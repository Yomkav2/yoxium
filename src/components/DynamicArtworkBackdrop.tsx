import { useEffect, useState } from "react";
import { useConfig } from "../lib/config";
import { currentTrack, usePlayer } from "../lib/player";
import { cn } from "../lib/format";

interface DynamicArtworkBackdropProps {
  cover?: string | null;
  extraBlur?: number;
  className?: string;
}

export function DynamicArtworkBackdrop({
  cover: propCover,
  extraBlur = 0,
  className,
}: DynamicArtworkBackdropProps = {}) {
  const bgStyle = useConfig((s) => s.config.bgStyle ?? "default");
  const dynamicBlur = useConfig((s) => s.config.dynamicBlur ?? 40);
  const dynamicOpacity = useConfig((s) => s.config.dynamicOpacity ?? 0.55);

  const playerTrack = usePlayer((s) => currentTrack(s));
  const currentCover = propCover !== undefined ? propCover : (playerTrack?.cover || null);

  const [activeCover, setActiveCover] = useState<string | null>(currentCover);
  const [prevCover, setPrevCover] = useState<string | null>(null);
  const [isFading, setIsFading] = useState(false);

  useEffect(() => {
    if (currentCover === activeCover) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    if (currentCover) {
      // Preload image before fading in
      const img = new Image();
      img.src = currentCover;
      img.onload = () => {
        if (cancelled) return;
        setPrevCover(activeCover);
        setActiveCover(currentCover);
        setIsFading(true);
        timer = setTimeout(() => {
          if (!cancelled) {
            setIsFading(false);
            setPrevCover(null);
          }
        }, 700);
      };
      img.onerror = () => {
        if (cancelled) return;
        setPrevCover(activeCover);
        setActiveCover(null);
      };
    } else {
      setPrevCover(activeCover);
      setActiveCover(null);
      setIsFading(true);
      timer = setTimeout(() => {
        if (!cancelled) {
          setIsFading(false);
          setPrevCover(null);
        }
      }, 700);
    }

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [currentCover, activeCover]);

  if (bgStyle !== "dynamic") return null;

  const totalBlur = Math.max(0, dynamicBlur + extraBlur);

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 z-0 overflow-hidden select-none",
        className,
      )}
    >
      {/* Previous cover while fading out */}
      {prevCover && isFading && (
        <div
          className="absolute -inset-10 bg-cover bg-center transition-opacity duration-700 ease-out"
          style={{
            backgroundImage: `url("${prevCover}")`,
            opacity: 0,
            filter: `blur(${totalBlur}px) saturate(135%)`,
            transform: "scale(1.15)",
          }}
        />
      )}

      {/* Current cover fading in */}
      {activeCover ? (
        <div
          className="absolute -inset-10 bg-cover bg-center transition-opacity duration-700 ease-out will-change-transform"
          style={{
            backgroundImage: `url("${activeCover}")`,
            opacity: dynamicOpacity,
            filter: `blur(${totalBlur}px) saturate(135%)`,
            transform: "scale(1.15)",
          }}
        />
      ) : (
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#121212] to-black opacity-60"
        />
      )}

      {/* Atmospheric dark vignette overlay for flawless text contrast */}
      <div className="absolute inset-0 bg-black/40 backdrop-contrast-[1.05]" />
    </div>
  );
}
