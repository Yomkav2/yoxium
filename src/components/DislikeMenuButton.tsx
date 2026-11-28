import { useEffect, useRef, useState } from "react";
import { ChevronDown, ThumbsDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Track } from "../lib/types";
import { usePlayer } from "../lib/player";
import { cn } from "../lib/format";

export function DislikeMenuButton({ track, className, iconSize = 16 }: { track: Track; className?: string; iconSize?: number }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const act = (target: "track" | "artist") => { void usePlayer.getState().dislikeCurrent(target); setOpen(false); };
  return <div ref={root} className="relative shrink-0">
    <button type="button" aria-label={t("menu.dislikeTrack")} title={t("menu.dislikeTrack")} aria-haspopup="menu" aria-expanded={open} onClick={(event) => { event.stopPropagation(); setOpen(value => !value); }} className={cn("inline-flex h-8 items-center justify-center gap-0.5 text-text-3 transition-colors hover:text-text-1", className)}>
      <ThumbsDown size={iconSize}/><ChevronDown size={11}/>
    </button>
    {open && <div role="menu" className="floating-surface absolute bottom-full right-0 z-[80] mb-2 w-48 border border-white/10 p-1 text-left shadow-xl">
      <button type="button" role="menuitem" onClick={() => act("track")} className="w-full px-3 py-2 text-left text-xs text-text-2 hover:text-accent">{t("menu.dislikeTrack")}</button>
      <button type="button" role="menuitem" disabled={!track.artistId} onClick={() => act("artist")} className="w-full px-3 py-2 text-left text-xs text-text-2 hover:text-accent disabled:opacity-40">{t("menu.dislikeArtist")}</button>
    </div>}
  </div>;
}
