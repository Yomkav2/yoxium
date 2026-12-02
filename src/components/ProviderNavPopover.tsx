import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Heart, ListMusic } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import type { Track } from "../lib/types";
import { menuPosition } from "../lib/menuPosition";
import { cn } from "../lib/format";
import { ProviderBadge } from "./ProviderBadge";

type Provider = Track["provider"];
const likedProviders: Provider[] = ["yandex", "soundcloud", "spotify", "deezer", "ytmusic", "vk", "local"];
const playlistProviders: Provider[] = ["yandex", "soundcloud", "spotify", "deezer", "ytmusic", "vk"];

export function ProviderNavPopover({ kind, className, label, mobile = false, collapsed = false }: {
  kind: "liked" | "playlists";
  className?: string;
  label: string;
  mobile?: boolean;
  collapsed?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ x: 8, y: 8 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const base = kind === "liked" ? "/liked" : "/playlists";
  const providers = kind === "liked" ? likedProviders : playlistProviders;
  const Icon = kind === "liked" ? Heart : ListMusic;
  const selected = location.pathname.startsWith(base);

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !buttonRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !menuRef.current) return;
    const place = () => {
      const anchor = buttonRef.current?.getBoundingClientRect();
      const menu = menuRef.current?.getBoundingClientRect();
      if (anchor && menu) setPosition(menuPosition(anchor.left, anchor.bottom + 8, menu.width, menu.height, innerWidth, innerHeight, mobile ? anchor.top : null));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(menuRef.current);
    window.addEventListener("resize", place);
    return () => { observer.disconnect(); window.removeEventListener("resize", place); };
  }, [open, mobile]);

  const providerName = (provider: Provider) => provider === "yandex" ? t("search.yandex")
    : provider === "soundcloud" ? t("search.soundcloud")
    : provider === "ytmusic" ? "YouTube Music"
    : provider === "vk" ? "VK Музыка"
    : provider === "local" ? t("liked.localSection", "Local files")
    : provider[0].toUpperCase() + provider.slice(1);
  const target = (provider?: Provider) => provider ? `${base}/${provider}` : base;

  return <>
    <button ref={buttonRef} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((value) => !value)} className={className}>
      {mobile ? <><span className={cn("grid h-7 w-10 place-items-center", selected ? "text-accent" : "text-text-3")}><Icon size={21} strokeWidth={selected ? 2.3 : 1.8} /></span><span className={cn("w-full truncate px-0.5 text-center text-[10px] font-medium leading-none", selected ? "text-accent font-bold" : "text-text-3 opacity-80")}>{label}</span></> : collapsed ? <Icon size={17} strokeWidth={selected ? 2.3 : 1.8}/> : <><Icon size={15} strokeWidth={2} /><span className="hidden sm:inline">{label}</span></>}
    </button>
    {open && createPortal(<div ref={menuRef} role="menu" aria-label={label} style={{ left: position.x, top: position.y }} className="fixed z-[90] min-w-52 max-h-[min(28rem,calc(100dvh-16px))] overflow-y-auto floating-surface border border-white/10 p-1">
      {kind === "playlists" && <>
        <button type="button" role="menuitem" onClick={() => navigate(target())} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-text-2 hover:text-text-1">
          <span className="grid h-4 w-4 place-items-center text-text-3"><Icon size={15} /></span>{t("common.all", "All services")}
        </button>
        <div className="my-1 border-t border-white/10" />
      </>}
      {providers.map((provider) => <button type="button" role="menuitem" key={provider} onClick={() => navigate(target(provider))} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-text-2 hover:text-text-1">
        <ProviderBadge provider={provider} className="h-4 w-4" />{providerName(provider)}
      </button>)}
    </div>, document.body)}
  </>;
}
