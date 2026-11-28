import { ChevronDown, ChevronUp, Pause, Play } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { usePinned } from "../lib/pinned";
import { usePlayer } from "../lib/player";
import { menuPosition } from "../lib/menuPosition";
import type { Track } from "../lib/types";
import { Cover } from "./Cover";
import { ArtistLinks } from "./ArtistLinks";
import { ProviderBadge } from "./ProviderBadge";
import { showTrackMenu } from "./ContextMenu";

export function HorizontalPins() {
  const { t } = useTranslation();
  const tracks = usePinned((s) => s.tracks);
  const reorderTracks = usePinned((s) => s.reorderTracks);
  const playingTrackKey = usePlayer((s) => { const track = s.queue[s.order[s.orderPos]]; return track ? `${track.provider}:${track.id}` : null; });
  const playing = usePlayer((s) => s.playing);
  const config = useConfig((s) => s.config);
  const collapsed = config.pinsCollapsible && (config.pinnedTracksCollapsed ?? config.pinsCollapsed);
  const [open, setOpen] = useState<{ provider: Track["provider"]; anchor: HTMLButtonElement } | null>(null);
  const [pos, setPos] = useState({ x: 8, y: 8 });
  const menuRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => [...new Set(tracks.map((track) => track.provider))], [tracks]);
  const group = useMemo(() => tracks.filter((track) => track.provider === open?.provider), [tracks, open?.provider]);
  const moveTrack = (from: number, to: number) => {
    if (to < 0 || to >= tracks.length) return;
    const next = [...tracks];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void reorderTracks(next);
  };
  const label = (provider: Track["provider"]) =>
    provider === "yandex"
      ? t("search.yandex")
      : provider === "soundcloud"
        ? "SoundCloud"
        : provider === "spotify"
          ? "Spotify"
          : provider === "deezer"
            ? "Deezer"
            : provider === "ytmusic"
              ? "YouTube Music"
              : provider === "vk"
                ? "VK Музыка"
                : t("nav.local");
  useEffect(() => { setOpen(null); }, [config.sidebarPosition, collapsed]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if ((event.target as Element)?.closest?.('[data-track-context-menu]')) return;
      if (!menuRef.current?.contains(event.target as Node) && !open.anchor.contains(event.target as Node)) setOpen(null);
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(null); open.anchor.focus(); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const place = () => {
      const anchor = open.anchor.getBoundingClientRect(), menu = menuRef.current?.getBoundingClientRect();
      if (menu) setPos(menuPosition(anchor.left, anchor.bottom + 8, menu.width, menu.height, innerWidth, innerHeight, config.sidebarPosition === "bottom" ? anchor.top : null));
    };
    place();
    const observer = new ResizeObserver(place); observer.observe(menuRef.current);
    window.addEventListener("resize", place);
    return () => { observer.disconnect(); window.removeEventListener("resize", place); };
  }, [open, config.sidebarPosition, group.length]);
  if (!tracks.length) return null;
  return <div className="flex shrink-0 items-center gap-1.5 border-l border-white/10 px-2 whitespace-nowrap">
    {config.pinsCollapsible ? <button type="button" aria-expanded={!collapsed} onClick={() => useConfig.getState().update({ pinnedTracksCollapsed: !collapsed })} className="flex items-center gap-1.5 whitespace-nowrap text-xs text-text-2 hover:text-text-1">{t("nav.pinned")}<ChevronDown size={13} className={`transition-transform ${collapsed ? "" : "rotate-180"}`} /></button> : <span className="whitespace-nowrap text-xs text-text-3">{t("nav.pinned")}</span>}
    {!collapsed && groups.map((provider) => <button type="button" key={provider} title={label(provider)} aria-label={`${t("nav.pinned")} · ${label(provider)}`} aria-haspopup="menu" aria-expanded={open?.provider === provider} onClick={(e) => setOpen(open?.provider === provider ? null : { provider, anchor: e.currentTarget })} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-2 hover:bg-surface-2"><ProviderBadge provider={provider} className="h-5 w-5" /></button>)}
    {open && createPortal(<div ref={menuRef} role="menu" aria-label={`${t("nav.pinned")} · ${label(open.provider)}`} style={{ left: pos.x, top: pos.y }} className="floating-surface fixed z-50 w-80 max-w-[calc(100vw-16px)] max-h-[min(24rem,calc(100dvh-16px))] overflow-y-auto overscroll-contain border border-white/10 p-1.5 shadow-2xl">
      {group.map((track, index) => {
        const trackKey = `${track.provider}:${track.id}`;
        const globalIndex = tracks.findIndex((item) => item.provider === track.provider && item.id === track.id);
        const isCurrent = playingTrackKey === trackKey;
        return <div tabIndex={0} role="menuitem" onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); event.currentTarget.click(); } }} title={`${track.title} — ${track.artist}`} key={trackKey} onClick={() => { usePlayer.getState().playQueue(group, index, t("nav.pinned")); setOpen(null); open.anchor.focus(); }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); showTrackMenu(track, e.clientX, e.clientY); }} className="group flex h-11 w-full items-center gap-2 border-b border-white/[0.04] px-1 text-left last:border-0 hover:bg-white/[0.025]">
          <Cover src={track.cover} size={30} track={track} />
          <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-text-1">{track.title}</span><ArtistLinks track={track} onNavigate={() => setOpen(null)} className="block truncate text-[10px] text-text-3" /></span>
          <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
            <button type="button" aria-label={t("sidebar.moveUp", "Move up")} title={t("sidebar.moveUp", "Move up")} disabled={globalIndex <= 0} onClick={(e) => { e.stopPropagation(); moveTrack(globalIndex, globalIndex - 1); }} className="grid h-6 w-6 place-items-center text-text-3 hover:text-accent disabled:opacity-20"><ChevronUp size={13}/></button>
            <button type="button" aria-label={t("sidebar.moveDown", "Move down")} title={t("sidebar.moveDown", "Move down")} disabled={globalIndex >= tracks.length - 1} onClick={(e) => { e.stopPropagation(); moveTrack(globalIndex, globalIndex + 1); }} className="grid h-6 w-6 place-items-center text-text-3 hover:text-accent disabled:opacity-20"><ChevronDown size={13}/></button>
            <button type="button" aria-label={isCurrent && playing ? t("player.pause") : t("player.play")} title={isCurrent && playing ? t("player.pause") : t("player.play")} onClick={(e) => { e.stopPropagation(); if (isCurrent) usePlayer.getState().toggle(); else usePlayer.getState().playQueue(group, index, t("nav.pinned")); }} className="grid h-6 w-6 place-items-center text-text-3 hover:text-accent">{isCurrent && playing ? <Pause size={13}/> : <Play size={13} fill="currentColor" strokeWidth={0}/>}</button>
          </div>
        </div>;
      })}
    </div>, document.body)}
  </div>;
}
