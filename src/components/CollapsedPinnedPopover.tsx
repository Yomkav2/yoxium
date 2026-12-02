import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronUp, Pause, Pin, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { usePinned } from "../lib/pinned";
import { usePlayer } from "../lib/player";
import { menuPosition } from "../lib/menuPosition";
import type { Track } from "../lib/types";
import { Cover } from "./Cover";
import { ProviderBadge } from "./ProviderBadge";

export function CollapsedPinnedPopover() {
  const { t } = useTranslation();
  const tracks = usePinned((s) => s.tracks);
  const reorder = usePinned((s) => s.reorderTracks);
  const position = useConfig((s) => s.config.sidebarPosition ?? "left");
  const [stage, setStage] = useState<"providers" | Track["provider"] | null>(null);
  const [pos, setPos] = useState({ x: 8, y: 8 });
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const providers = useMemo(() => [...new Set(tracks.map((track) => track.provider))], [tracks]);
  const group = useMemo(() => tracks.filter((track) => track.provider === stage), [tracks, stage]);
  const currentKey = usePlayer((s) => { const track = s.queue[s.order[s.orderPos]]; return track ? track.provider + ":" + track.id : null; });
  const playing = usePlayer((s) => s.playing);
  useEffect(() => {
    if (!stage) return;
    const onPointer = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setStage(null); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setStage(null); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [stage]);
  useLayoutEffect(() => {
    if (!stage || !trigger.current || !menu.current) return;
    const place = () => {
      const anchor = trigger.current?.getBoundingClientRect(), rect = menu.current?.getBoundingClientRect();
      if (!anchor || !rect) return;
      const horizontal = position === "top" || position === "bottom";
      const x = horizontal ? anchor.left : position === "right" ? anchor.left - rect.width - 8 : anchor.right + 8;
      const y = horizontal && position === "top" ? anchor.bottom + 8 : horizontal ? anchor.top - rect.height - 8 : anchor.top;
      setPos(menuPosition(x, y, rect.width, rect.height, innerWidth, innerHeight));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(menu.current);
    window.addEventListener("resize", place);
    return () => { observer.disconnect(); window.removeEventListener("resize", place); };
  }, [stage, position, group.length, providers.length]);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= tracks.length) return;
    const next = [...tracks]; const [track] = next.splice(from, 1); next.splice(to, 0, track); void reorder(next);
  };
  const label = (provider: Track["provider"]) => provider === "yandex" ? t("search.yandex") : provider === "soundcloud" ? "SoundCloud" : provider === "ytmusic" ? "YouTube Music" : provider === "vk" ? "VK Музыка" : provider === "local" ? t("liked.localSection", "Local files") : provider[0].toUpperCase() + provider.slice(1);
  if (!tracks.length) return null;
  return <>
    <button ref={trigger} type="button" aria-label={t("nav.pinned")} title={t("nav.pinned")} aria-haspopup="menu" aria-expanded={!!stage} onClick={() => setStage((value) => value ? null : "providers")} className={`grid h-8 ${position === "top" || position === "bottom" ? "w-8" : "w-full"} shrink-0 place-items-center text-text-3 transition-colors hover:text-text-1`}><Pin size={17}/></button>
    {stage && createPortal(<div ref={menu} role="menu" style={{ left: pos.x, top: pos.y }} className="floating-surface fixed z-[90] w-72 max-w-[calc(100vw-16px)] max-h-[min(26rem,calc(100dvh-16px))] overflow-y-auto border border-white/10 p-1.5 shadow-2xl">
      {stage === "providers" ? providers.map((provider) => <button key={provider} type="button" role="menuitem" onClick={() => setStage(provider)} className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm text-text-2 transition-colors hover:text-text-1">
        <ProviderBadge provider={provider} className="h-5 w-5"/><span className="min-w-0 flex-1 truncate">{label(provider)}</span><span className="text-xs tabular-nums text-text-3">{tracks.filter((track) => track.provider === provider).length}</span><ChevronDown className="-rotate-90 text-text-3" size={13}/>
      </button>) : <>
        <div className="flex items-center gap-2 border-b border-white/10 px-1 pb-2">
          <button type="button" aria-label={t("common.back")} onClick={() => setStage("providers")} className="grid h-7 w-7 place-items-center text-text-3 hover:text-text-1"><ChevronLeft size={15}/></button>
          <ProviderBadge provider={stage} className="h-5 w-5"/>
          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-text-2">{label(stage)}</span>
        </div>
        {group.map((track, index) => {
          const trackKey = track.provider + ":" + track.id;
          const global = tracks.findIndex((item) => item.provider === track.provider && item.id === track.id);
          const active = currentKey === trackKey;
          return <div key={trackKey} className="group flex min-w-0 items-center gap-2 border-b border-white/[.04] py-1.5 last:border-0">
            <Cover src={track.cover} size={32} track={track}/>
            <button type="button" role="menuitem" onClick={() => { usePlayer.getState().playQueue(group, index, t("nav.pinned")); setStage(null); }} className="min-w-0 flex-1 text-left">
              <span className="block truncate text-xs font-medium text-text-1">{track.title}</span><span className="block truncate text-[10px] text-text-3">{track.artist}</span>
            </button>
            <button type="button" aria-label={t("sidebar.moveUp", "Move up")} title={t("sidebar.moveUp", "Move up")} disabled={global <= 0} onClick={() => move(global, global - 1)} className="grid h-6 w-6 place-items-center text-text-3 hover:text-accent disabled:opacity-20"><ChevronUp size={13}/></button>
            <button type="button" aria-label={t("sidebar.moveDown", "Move down")} title={t("sidebar.moveDown", "Move down")} disabled={global >= tracks.length - 1} onClick={() => move(global, global + 1)} className="grid h-6 w-6 place-items-center text-text-3 hover:text-accent disabled:opacity-20"><ChevronDown size={13}/></button>
            <button type="button" aria-label={active && playing ? t("player.pause") : t("player.play")} title={active && playing ? t("player.pause") : t("player.play")} onClick={() => active ? usePlayer.getState().toggle() : usePlayer.getState().playQueue(group, index, t("nav.pinned"))} className="grid h-6 w-6 place-items-center text-text-3 hover:text-text-1">{active && playing ? <Pause size={13}/> : <Play size={13} fill="currentColor" strokeWidth={0}/>}</button>
          </div>;
        })}
      </>}
    </div>, document.body)}
  </>;
}
