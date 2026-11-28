import { menuPosition } from "../lib/menuPosition";
import { Copy, Download, ExternalLink, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { getHighResCover } from "../lib/coverModal";
import { useToast } from "../lib/albums";
import { cn } from "../lib/format";
import type { Track } from "../lib/types";
import { ArtistLinks } from "./ArtistLinks";

interface CoverHoverCardProps {
  track: Track | null;
  children: ReactNode;
}

export function CoverHoverCard({ track, children }: CoverHoverCardProps) {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);

  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 16, top: 84 });

  const triggerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateCoords = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const card=cardRef.current?.getBoundingClientRect();
    const height=card?.height??400,width=card?.width??288;
    const pos=menuPosition(rect.left,rect.bottom+10,width,height,innerWidth,innerHeight,rect.top>=height+20?rect.top:null);
    setCoords({left:pos.x,top:pos.y});
  };

  useLayoutEffect(()=>{if(!isOpen)return;updateCoords();const observer=new ResizeObserver(updateCoords);if(cardRef.current)observer.observe(cardRef.current);window.addEventListener('resize',updateCoords);return()=>{observer.disconnect();window.removeEventListener('resize',updateCoords);};},[isOpen]);

  const clearTimers = () => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    if (!track?.cover) return;
    clearTimers();
    openTimerRef.current = setTimeout(() => {
      updateCoords();
      setIsOpen(true);
    }, 180);
  };

  const handleMouseLeave = () => {
    clearTimers();
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 250);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (!track?.cover) return;
    e.stopPropagation();
    clearTimers();
    updateCoords();
    setIsOpen((prev) => !prev);
  };

  // Close on Escape or click outside
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        cardRef.current &&
        !cardRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleResize = () => updateCoords();

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [isOpen]);

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => { clearTimers(); setIsOpen(false); }, [track?.id]);

  const highResSrc = getHighResCover(track?.cover);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!highResSrc) return;
    try {
      const resp = await fetch(highResSrc);
      const blob = await resp.blob();
      const img = new Image();
      const url = URL.createObjectURL(blob);
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 500;
      canvas.height = img.naturalHeight || 500;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            void navigator.clipboard?.write([new ClipboardItem({ "image/png": pngBlob })]);
            toast(t("menu.coverCopied", "Cover image copied"));
          }
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    } catch {
      void navigator.clipboard?.writeText(highResSrc);
      toast(t("menu.coverCopied", "Cover link copied"));
    }
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!highResSrc) return;
    try {
      const resp = await fetch(highResSrc);
      const blob = await resp.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const title = track?.title || "cover";
      const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_");
      a.download = `${safeTitle}_cover.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
      toast(t("menu.savedTo", { path: `${safeTitle}_cover.jpg` }));
    } catch {
      toast(t("common.error"));
    }
  };

  return (
    <>
      <div
        ref={triggerRef}
        role={track?.cover ? "button" : undefined}
        tabIndex={track?.cover ? 0 : undefined}
        aria-label={t("menu.viewCover")}
        aria-expanded={isOpen}
        onKeyDown={(e) => {
          if (track?.cover && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            e.stopPropagation();
            clearTimers();
            updateCoords();
            setIsOpen((open) => !open);
          }
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleClick}
        className="relative shrink-0"
      >
        {children}
      </div>

      {isOpen && track?.cover && createPortal(
        <div
          ref={cardRef}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onMouseEnter={() => clearTimers()}
          onMouseLeave={handleMouseLeave}
          style={{
            left: coords.left,
            top: coords.top,
          }}
          className={cn(
            "fixed z-[80] w-72 max-w-[calc(100vw-24px)] rounded-2xl border border-white/10 floating-surface p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.9)]",
            "hover-card-entrance select-none",
          )}
        >
          {/* Card Close Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
            }}
            title="Close"
            className="absolute right-4 top-4 z-10 grid h-7 w-7 place-items-center rounded-lg bg-black/70 text-text-2 hover:text-white hover:bg-black/90 transition-colors border border-white/10 cursor-pointer shadow-md"
          >
            <X size={14} />
          </button>

          {/* Large Cover Preview */}
          <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-surface-2 border border-white/5 shadow-inner">
            <img
              src={highResSrc || track.cover}
              alt={track.title}
              draggable={false}
              className="h-full w-full object-cover select-none"
            />
          </div>

          {/* Track Meta & Action Buttons */}
          <div className="mt-3 flex items-center justify-between gap-2.5 min-w-0">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-text-1">{track.title}</p>
              <div className="mt-0.5 truncate text-[11px] text-text-3">
                <ArtistLinks track={track} onNavigate={() => setIsOpen(false)} className="truncate" />
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                title={t("menu.copyCover", "Copy cover image")}
                className="grid h-7 w-7 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white border border-white/5 transition-colors cursor-pointer"
              >
                <Copy size={13} />
              </button>
              <button
                type="button"
                onClick={handleDownload}
                title={t("menu.saveCover", "Save cover image")}
                className="grid h-7 w-7 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white border border-white/5 transition-colors cursor-pointer"
              >
                <Download size={13} />
              </button>
              {track.permalink && (
                <a
                  href={track.permalink}
                  target="_blank"
                  rel="noreferrer"
                  title={t("menu.share", "Open track link")}
                  className="grid h-7 w-7 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white border border-white/5 transition-colors cursor-pointer"
                >
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
          </div>
        </div>, document.body
      )}
    </>
  );
}
