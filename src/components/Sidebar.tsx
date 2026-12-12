import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Disc,
  HardDrive,
  Heart,
  House,
  ListMusic,
  Loader2,
  Radio,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation, useNavigate } from "react-router";
import { useAlbums } from "../lib/albums";
import { useConfig } from "../lib/config";
import { cn } from "../lib/format";
import { usePinned } from "../lib/pinned";
import { usePlayer } from "../lib/player";
import { useYoxiumAuth } from "../lib/yoxiumAuth";
import { SETTINGS_CATEGORIES, useSettingsTab } from "../lib/settingsTab";
import { showTrackMenu } from "./ContextMenu";
import { Cover } from "./Cover";
import { ProviderBadge } from "./ProviderBadge";
import type { LucideIcon } from "lucide-react";
import type { Track } from "../lib/types";
import { ProviderNavPopover } from "./ProviderNavPopover";
import { CollapsedPinnedPopover } from "./CollapsedPinnedPopover";

function DiscordIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className ?? "text-[#5865F2]"}
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function SidebarAccount({
  collapsed = false,
  horizontal = false,
}: {
  collapsed?: boolean;
  horizontal?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loggingIn, startLogin } = useYoxiumAuth();

  if (user) {
    return (
      <button
        type="button"
        onClick={() => navigate("/settings")}
        title={`${user.displayName || user.username} (@${user.username})`}
        className={cn(
          "group relative flex items-center rounded-xl border border-white/10 bg-surface-2/60 text-left transition-all hover:border-white/20 hover:bg-surface-2 raised cursor-pointer overflow-hidden",
          collapsed && "justify-center",
          horizontal
            ? "h-10 px-2 max-w-[200px] sm:max-w-[240px] gap-2 shrink-0"
            : "mt-1.5 h-11 w-full",
        )}
      >
        <div className={cn("grid shrink-0 place-items-center", horizontal ? "h-8 w-8" : "h-11 w-11")}>
          {user.avatar ? (
            <img
              src={user.avatar}
              alt={user.displayName}
              className="h-7 w-7 rounded-lg object-cover border border-white/10"
            />
          ) : (
            <div className="grid h-7 w-7 place-items-center rounded-lg bg-surface-3 text-text-2 border border-white/10 font-bold text-xs">
              {(user.displayName || user.username || "U").slice(0, 1).toUpperCase()}
            </div>
          )}
        </div>
        {!collapsed && <div
          className={cn(
            "min-w-0 flex-1 pr-1.5 transition-opacity duration-150",
            !horizontal && collapsed ? "opacity-0 pointer-events-none" : "opacity-100",
          )}
        >
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-text-1 group-hover:text-white">
              {user.displayName || user.username}
            </span>
            {user.hasPremium ? (
              <span className="relative shrink-0 overflow-hidden rounded px-1.5 py-0.2 text-[8px] font-bold font-syncopate uppercase tracking-wider text-white bg-gradient-to-b from-[#b81d1d] to-[#7f1111] border border-red-500/30 after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-[35%] after:bg-gradient-to-b after:from-white/35 after:to-transparent">
                PREMIUM
              </span>
            ) : (
              <span className="shrink-0 rounded px-1.5 py-0.2 text-[8px] font-semibold uppercase tracking-wider text-text-3 bg-white/5 border border-white/10">
                FREE
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-text-3 font-normal">
            @{user.username}
          </p>
        </div>}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void startLogin()}
      disabled={loggingIn}
      title={t("settings.yoxiLoginDiscord")}
      className={cn(
        "group relative flex items-center rounded-xl border border-white/10 bg-surface-2/70 text-text-1 transition-all hover:bg-surface-2 hover:border-white/20 active:scale-[0.98] disabled:opacity-50 cursor-pointer overflow-hidden",
        collapsed && "justify-center",
        horizontal ? "h-10 px-2.5 gap-2 shrink-0" : "mt-1.5 h-10 w-full",
      )}
    >
      <div className={cn("grid shrink-0 place-items-center", horizontal ? "h-7 w-7" : "h-10 w-10")}>
        {loggingIn ? (
          <Loader2 size={14} className="spinner text-text-2" />
        ) : (
          <DiscordIcon size={16} />
        )}
      </div>
      {!collapsed && <span
        className={cn(
          "truncate min-w-0 pr-1.5 text-xs font-semibold transition-opacity duration-150",
          !horizontal && collapsed ? "opacity-0 pointer-events-none" : "opacity-100",
        )}
      >
        {loggingIn ? t("settings.yoxiLoggingIn") : t("settings.yoxiLoginDiscord")}
      </span>}
    </button>
  );
}

function NavItem({
  to,
  icon: Icon,
  label,
  collapsed = false,
  provider,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  collapsed?: boolean;
  provider?: Track["provider"];
}) {
  return (
    <NavLink
      to={to}
      end={to === "/" || to === "/liked" || to === "/playlists"}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          "flex h-10 shrink-0 w-full items-center rounded-md border border-transparent text-sm font-medium transition-colors overflow-hidden",
          collapsed && "justify-center",
          isActive
            ? "border-accent/25 bg-accent/10 text-accent"
            : "text-text-2 hover:border-white/10 hover:bg-white/[0.025] hover:text-text-1",
        )
      }
    >
      <div className={cn("grid h-10 w-10 shrink-0 place-items-center", collapsed && "mx-auto")}>
        {provider ? <ProviderBadge provider={provider} className="h-4 w-4" /> : <Icon size={18} strokeWidth={1.9} />}
      </div>
      {!collapsed && <span className="min-w-0 truncate pr-3">
        {label}
      </span>}
    </NavLink>
  );
}

function SettingsSidebar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeTab, setActiveTab } = useSettingsTab();
  const sidebarPosition = useConfig((s) => s.config.sidebarPosition ?? "left");
  const sidebarCollapsed = useConfig((s) => s.config.sidebarCollapsed === true);
  const updateConfig = useConfig((s) => s.update);
  const isRight = sidebarPosition === "right";

  const toggleCollapsed = () => {
    updateConfig({ sidebarCollapsed: !sidebarCollapsed });
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/");
    }
  };

  const categories = SETTINGS_CATEGORIES.map(category => ({
    tab: category.id,
    label: t(category.labelKey),
    icon: category.icon,
  }));

  const isHorizontal = sidebarPosition === "top" || sidebarPosition === "bottom";
  if (isHorizontal) {
    return (
      <aside
        onWheel={(event) => { const el = event.currentTarget; if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && el.scrollWidth > el.clientWidth) { el.scrollLeft += event.deltaY; event.preventDefault(); } }}
        className={cn(
          "flex shrink-0 flex-row items-center gap-1.5 h-12 w-full px-3 py-1 glass-surface bg-surface-1/70 backdrop-blur-xl border-line overflow-x-auto overflow-y-hidden select-none z-10",
          sidebarPosition === "top" ? "border-b" : "border-t",
        )}
      >
        <button
          onClick={handleBack}
          title={t("common.back")}
          className="flex h-8 shrink-0 items-center gap-1.5 px-2.5 rounded-lg text-text-2 hover:bg-surface-2 hover:text-text-1 text-xs font-semibold cursor-pointer"
        >
          <ArrowLeft size={16} strokeWidth={2} />
          <span>{t("common.back")}</span>
        </button>
        <div className="h-4 w-[1px] bg-white/10 shrink-0 mx-1" />
        <div className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0">
          {categories.map((c) => {
            const Icon = c.icon;
            const active = activeTab === c.tab;
            return (
              <button
                key={c.tab}
                aria-pressed={active}
                onClick={() => setActiveTab(c.tab)}
                className={cn(
                  "flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap",
                  active
                    ? "bg-surface-2 text-text-1 font-semibold"
                    : "text-text-2 hover:bg-surface-2/60 hover:text-text-1",
                )}
              >
                <Icon size={15} strokeWidth={1.9} />
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto glass-surface bg-surface-1/70 backdrop-blur-xl px-2 py-3 select-none sidebar-layout [&>*]:shrink-0",
        isRight
          ? "border-l border-line"
          : "border-r border-line",
        sidebarCollapsed ? "w-[68px]" : "w-[232px]",
      )}
    >
      <div className={cn("flex items-center pb-2 mb-1 border-b border-white/5 px-1 h-10 w-full overflow-hidden", sidebarCollapsed ? "justify-center" : "justify-between")}>
        {sidebarCollapsed ? (
          <button type="button" onClick={toggleCollapsed} title={t("sidebar.expand", "Expand sidebar")} aria-label={t("sidebar.expand", "Expand sidebar")} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-3 hover:text-text-1 hover:bg-surface-2 transition-colors cursor-pointer">
            {isRight ? <PanelRightOpen size={17} strokeWidth={2} /> : <PanelLeftOpen size={17} strokeWidth={2} />}
          </button>
        ) : (
          <>
            <button onClick={handleBack} title={t("common.back")} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1 cursor-pointer">
              <ArrowLeft size={18} strokeWidth={2} />
            </button>
            <span className="ml-2 min-w-0 flex-1 truncate font-syncopate text-xs font-bold uppercase tracking-wider text-text-1">{t("nav.settings")}</span>
            <button type="button" onClick={toggleCollapsed} title={t("sidebar.collapse", "Collapse sidebar")} aria-label={t("sidebar.collapse", "Collapse sidebar")} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-3 hover:text-text-1 hover:bg-surface-2 transition-colors cursor-pointer">
              {isRight ? <PanelRightClose size={17} strokeWidth={2} /> : <PanelLeftClose size={17} strokeWidth={2} />}
            </button>
          </>
        )}
      </div>

      <div className="flex flex-col gap-1 w-full">
        {categories.map((cat) => {
          const Icon = cat.icon;
          const active = activeTab === cat.tab;
          return (
            <button
              key={cat.tab}
              aria-pressed={active}
              onClick={() => setActiveTab(cat.tab)}
              title={sidebarCollapsed ? cat.label : undefined}
              className={cn(
                "relative flex h-10 shrink-0 w-full items-center rounded-lg text-sm font-medium transition-colors cursor-pointer overflow-hidden",
                sidebarCollapsed && "justify-center",
                active
                  ? "bg-surface-2 text-text-1 font-semibold"
                  : "text-text-2 hover:bg-surface-2/60 hover:text-text-1",
              )}
            >
              {active && (
                <span
                  className={cn(
                    "absolute top-2 bottom-2 w-1 bg-accent",
                    isRight ? "right-0 rounded-l-full" : "left-0 rounded-r-full",
                  )}
                />
              )}
              <div className={cn("grid h-10 w-10 shrink-0 place-items-center", sidebarCollapsed && "mx-auto")}>
                <Icon size={18} strokeWidth={1.9} className={cn(active && "text-accent")} />
              </div>
              {!sidebarCollapsed && <span className="min-w-0 truncate pr-3">{cat.label}</span>}
            </button>
          );
        })}
      </div>

      <div className="mt-auto pt-3 border-t border-white/5 w-full">
        <button
          onClick={handleBack}
          title={sidebarCollapsed ? t("common.back") : undefined}
          className={cn("flex h-10 shrink-0 w-full items-center rounded-lg text-sm font-medium text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1 cursor-pointer overflow-hidden", sidebarCollapsed && "justify-center")}
        >
          <div className={cn("grid h-10 w-10 shrink-0 place-items-center", sidebarCollapsed && "mx-auto")}>
            <ArrowLeft size={18} strokeWidth={1.9} />
          </div>
          {!sidebarCollapsed && <span className="min-w-0 truncate pr-3">{t("common.back")}</span>}
        </button>
      </div>
    </aside>
  );
}

function MainSidebar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pinVisibility = useConfig((s) => s.config.pinVisibility);
  const sidebarCollapsed = useConfig((s) => s.config.sidebarCollapsed === true);
  const pinsCollapsible = useConfig((s) => s.config.pinsCollapsible === true);
  const tracksCollapsed = useConfig((s) => s.config.pinnedTracksCollapsed ?? true);
  const playlistsCollapsed = useConfig((s) => s.config.pinnedPlaylistsCollapsed ?? true);
  const likedNavCollapsed = useConfig((s) => s.config.likedNavCollapsed ?? true);
  const playlistsNavCollapsed = useConfig((s) => s.config.playlistsNavCollapsed ?? true);
  const tracksHidden = tracksCollapsed && !sidebarCollapsed;
  const playlistsHidden = playlistsCollapsed && !sidebarCollapsed;
  const pinHeading = (label: string, kind: "tracks" | "playlists") => {
    const collapsed = kind === "tracks" ? tracksCollapsed : playlistsCollapsed;
    return <button type="button" aria-expanded={!collapsed} onClick={() => useConfig.getState().update(kind === "tracks" ? { pinnedTracksCollapsed: !collapsed } : { pinnedPlaylistsCollapsed: !collapsed })} className="flex w-full items-center justify-between px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-text-3 hover:text-text-1">
      {label}<ChevronDown size={13} className={cn("transition-transform", !collapsed && "rotate-180")} />
    </button>
  };
  const collapsedServices = useConfig((s) => s.config.pinnedServiceCollapsed);
  const pinGroupByService = useConfig((s) => s.config.pinGroupByService === true);
  const sidebarPosition = useConfig((s) => s.config.sidebarPosition ?? "left");
  const updateConfig = useConfig((s) => s.update);

  const isRight = sidebarPosition === "right";

  const albums = useAlbums((s) => s.albums);
  const loadAlbums = useAlbums((s) => s.load);
  const albumsLoaded = useAlbums((s) => s.loaded);

  const pinned = usePinned((s) => s.tracks);
  const pinnedPlaylists = usePinned((s) => s.playlists);
  const pinnedLoaded = usePinned((s) => s.loaded);
  const loadPinned = usePinned((s) => s.load);
  const reorderTracks = usePinned((s) => s.reorderTracks);
  const reorderPlaylists = usePinned((s) => s.reorderPlaylists);
  const togglePlaylist = usePinned((s) => s.togglePlaylist);
  const playQueue = usePlayer((s) => s.playQueue);
  const playingTrackKey = usePlayer((s) => {
    const track = s.queue[s.order[s.orderPos]];
    return track ? `${track.provider}:${track.id}` : null;
  });
  const isPlaying = usePlayer((s) => s.playing);

  // Drag and drop state for pinned tracks and playlists
  const [draggedTrackIndex, setDraggedTrackIndex] = useState<number | null>(null);
  const [dragOverTrackIndex, setDragOverTrackIndex] = useState<number | null>(null);
  const [draggedPlaylistIndex, setDraggedPlaylistIndex] = useState<number | null>(null);
  const [dragOverPlaylistIndex, setDragOverPlaylistIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!albumsLoaded) void loadAlbums();
    if (!pinnedLoaded) void loadPinned();
  }, [albumsLoaded, pinnedLoaded, loadAlbums, loadPinned]);

  const moveTrack = (from: number, to: number) => {
    if (to < 0 || to >= pinned.length) return;
    const next = [...pinned];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void reorderTracks(next);
  };

  const movePlaylist = (from: number, to: number) => {
    if (to < 0 || to >= pinnedPlaylists.length) return;
    const next = [...pinnedPlaylists];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void reorderPlaylists(next);
  };

  const serviceGroups = [
    { key: "yandex", label: "Яндекс Музыка", match: (p: string) => p === "yandex" },
    { key: "soundcloud", label: "SoundCloud", match: (p: string) => p === "soundcloud" },
    { key: "spotify", label: "Spotify", match: (p: string) => p === "spotify" },
    { key: "deezer", label: "Deezer", match: (p: string) => p === "deezer" },
    { key: "ytmusic", label: "YouTube Music", match: (p: string) => p === "ytmusic" },
    { key: "vk", label: "VK Музыка", match: (p: string) => p === "vk" },
    {
      key: "local",
      label: t("liked.localSection", "Локальные"),
      match: (p: string) => p === "local",
    },
  ];

  const renderPinnedTrack = (track: (typeof pinned)[number], i: number) => {
    return (
      <div
        key={`${track.provider}:${track.id}`}
        draggable={!sidebarCollapsed}
        onDragStart={(e) => {
          if (sidebarCollapsed) return;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", `track:${i}`);
          setDraggedTrackIndex(i);
        }}
        onDragOver={(e) => {
          if (sidebarCollapsed) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setDragOverTrackIndex(i);
        }}
        onDragLeave={() => {
          setDragOverTrackIndex((cur) => (cur === i ? null : cur));
        }}
        onDrop={(e) => {
          if (sidebarCollapsed) return;
          e.preventDefault();
          if (draggedTrackIndex !== null && draggedTrackIndex !== i) {
            moveTrack(draggedTrackIndex, i);
          }
          setDraggedTrackIndex(null);
          setDragOverTrackIndex(null);
        }}
        onDragEnd={() => {
          setDraggedTrackIndex(null);
          setDragOverTrackIndex(null);
        }}
        onClick={() => playQueue(pinned, i)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          showTrackMenu(track, e.clientX, e.clientY);
        }}
        title={`${track.title} • ${track.artist}`}
        className={cn(
          "group relative flex h-11 w-full items-center overflow-hidden text-left transition-colors hover:bg-white/[0.025] cursor-pointer",
          !sidebarCollapsed && "cursor-grab active:cursor-grabbing",
          draggedTrackIndex === i && "opacity-40",
          dragOverTrackIndex === i && "border-t-2 border-accent bg-accent/10",
        )}
      >
        <div className="grid h-11 w-10 shrink-0 place-items-center">
          <Cover src={track.cover} size={30} rounded="rounded-sm" />
        </div>
        <span className={cn("min-w-0 flex-1 pr-1 transition-opacity duration-150", sidebarCollapsed ? "opacity-0 pointer-events-none" : "opacity-100")}>
          <span className="block truncate text-[12px] font-medium text-text-1">{track.title}</span>
          <span className="block truncate text-[10px] text-text-3">{track.artist}</span>
        </span>
        {!sidebarCollapsed && (
          <div className="flex items-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity gap-0.5 pr-1 shrink-0">
            <button
              type="button"
              title={t("widgets.moveUp", "Move up")}
              onClick={(e) => {
                e.stopPropagation();
                moveTrack(i, i - 1);
              }}
              disabled={i === 0}
              className="grid h-5 w-5 place-items-center text-text-3 hover:text-accent disabled:opacity-20 cursor-pointer"
            >
              <ChevronUp size={12} />
            </button>
            <button
              type="button"
              title={t("widgets.moveDown", "Move down")}
              onClick={(e) => {
                e.stopPropagation();
                moveTrack(i, i + 1);
              }}
              disabled={i === pinned.length - 1}
              className="grid h-5 w-5 place-items-center text-text-3 hover:text-accent disabled:opacity-20 cursor-pointer"
            >
              <ChevronDown size={12} />
            </button>
            <button type="button" aria-label={playingTrackKey === `${track.provider}:${track.id}` && isPlaying ? t("player.pause") : t("player.play")} title={playingTrackKey === `${track.provider}:${track.id}` && isPlaying ? t("player.pause") : t("player.play")} onClick={(event) => { event.stopPropagation(); if (playingTrackKey === `${track.provider}:${track.id}`) usePlayer.getState().toggle(); else playQueue(pinned, i); }} className="grid h-5 w-5 place-items-center text-text-3 hover:text-accent">
              {playingTrackKey === `${track.provider}:${track.id}` && isPlaying ? <Pause size={12} /> : <Play size={12} fill="currentColor" strokeWidth={0} />}
            </button>
          </div>
        )}
      </div>
    );
  };

  const toggleCollapsed = () => {
    updateConfig({ sidebarCollapsed: !sidebarCollapsed });
  };

  const isHorizontal = sidebarPosition === "top" || sidebarPosition === "bottom";
  if (isHorizontal) {
    return (
      <aside
        onWheel={(event) => { const el = event.currentTarget; if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && el.scrollWidth > el.clientWidth) { el.scrollLeft += event.deltaY; event.preventDefault(); } }}
        className={cn(
          "flex shrink-0 flex-row items-center gap-1.5 h-12 w-full px-3 py-1 glass-surface bg-surface-1/70 backdrop-blur-xl border-line select-none overflow-x-auto overflow-y-hidden z-10",
          sidebarPosition === "top" ? "border-b" : "border-t",
        )}
      >
        {/* Navigation Links */}
        <div className="flex items-center gap-1 shrink-0">
          <NavLink
            to="/"
            end
            title={t("nav.home")}
            className={({ isActive }) =>
              cn(
                "flex h-8 shrink-0 items-center gap-2 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap",
                isActive ? "bg-surface-2 text-text-1 font-semibold" : "text-text-2 hover:bg-surface-2/60 hover:text-text-1",
              )
            }
          >
            <House size={15} strokeWidth={2} />
            <span className="hidden sm:inline">{t("nav.home")}</span>
          </NavLink>
          <NavLink
            to="/stations"
            title={t("nav.stations")}
            className={({ isActive }) =>
              cn(
                "flex h-8 shrink-0 items-center gap-2 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap",
                isActive ? "bg-surface-2 text-text-1 font-semibold" : "text-text-2 hover:bg-surface-2/60 hover:text-text-1",
              )
            }
          >
            <Radio size={15} strokeWidth={2} />
            <span className="hidden sm:inline">{t("nav.stations")}</span>
          </NavLink>
          <NavLink
            to="/search"
            title={t("nav.search")}
            className={({ isActive }) =>
              cn(
                "flex h-8 shrink-0 items-center gap-2 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap",
                isActive ? "bg-surface-2 text-text-1 font-semibold" : "text-text-2 hover:bg-surface-2/60 hover:text-text-1",
              )
            }
          >
            <Search size={15} strokeWidth={2} />
            <span className="hidden sm:inline">{t("nav.search")}</span>
          </NavLink>
          <ProviderNavPopover kind="liked" label={t("nav.liked")} className="flex h-8 shrink-0 items-center gap-2 px-2.5 rounded-sm text-xs font-medium text-text-2 transition-colors hover:text-accent whitespace-nowrap" />
          <ProviderNavPopover kind="playlists" label={t("nav.playlists")} className="flex h-8 shrink-0 items-center gap-2 px-2.5 rounded-sm text-xs font-medium text-text-2 transition-colors hover:text-accent whitespace-nowrap" />
          <NavLink
            to="/local"
            title={t("nav.local")}
            className={({ isActive }) =>
              cn(
                "flex h-8 shrink-0 items-center gap-2 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap",
                isActive ? "bg-surface-2 text-text-1 font-semibold" : "text-text-2 hover:bg-surface-2/60 hover:text-text-1",
              )
            }
          >
            <HardDrive size={15} strokeWidth={2} />
            <span className="hidden sm:inline">{t("nav.local")}</span>
          </NavLink>
          {albums.length > 0 && <div className="ml-1 flex h-8 shrink-0 items-center gap-1 border-l border-white/10 pl-2">
            <Disc size={14} className="text-text-3" />
            {albums.map((album) => <button key={album.id} type="button" title={album.name} onClick={() => navigate(`/album/${album.id}`)} className="max-w-36 truncate rounded px-2 py-1 text-xs text-text-2 hover:bg-surface-2 hover:text-text-1">{album.name}</button>)}
          </div>}
        </div>

        {(pinVisibility === "sidebar" || pinVisibility === "both") && <CollapsedPinnedPopover />}

        {/* Right Section: Stats, Settings, Account */}
        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          <NavLink
            to="/stats"
            title={t("nav.stats")}
            className={({ isActive }) =>
              cn(
                "flex h-8 w-8 items-center justify-center rounded-lg text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1",
                isActive && "bg-surface-2 text-text-1",
              )
            }
          >
            <Activity size={16} strokeWidth={2} />
          </NavLink>
          <NavLink
            to="/settings"
            title={t("nav.settings")}
            className={({ isActive }) =>
              cn(
                "flex h-8 w-8 items-center justify-center rounded-lg text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1",
                isActive && "bg-surface-2 text-text-1",
              )
            }
          >
            <Settings size={16} strokeWidth={2} />
          </NavLink>
          <SidebarAccount horizontal={true} />
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col gap-0.5 overflow-x-hidden overflow-y-auto glass-surface bg-surface-1/70 backdrop-blur-xl px-2 py-3 select-none sidebar-layout [&>*]:shrink-0",
        isRight
          ? "border-l border-line slide-in-from-right-2"
          : "border-r border-line slide-in-from-left-2",
        sidebarCollapsed ? "w-[68px]" : "w-[232px]",
      )}
    >
      {/* Top Header Row with Expand/Collapse toggle */}
      <div className={cn("flex items-center pb-2 mb-1 border-b border-white/5 px-1 h-10 w-full overflow-hidden", sidebarCollapsed ? "justify-center" : "justify-between")}>
        {!sidebarCollapsed && <span className="ml-1 min-w-0 flex-1 truncate font-syncopate text-[11px] font-bold uppercase tracking-widest text-text-3">YOXIUM</span>}
        <button
          type="button"
          onClick={toggleCollapsed}
          title={sidebarCollapsed ? t("sidebar.expand", "Expand sidebar") : t("sidebar.collapse", "Collapse sidebar")}
          aria-label={sidebarCollapsed ? t("sidebar.expand", "Expand sidebar") : t("sidebar.collapse", "Collapse sidebar")}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-3 hover:text-text-1 hover:bg-surface-2 transition-colors cursor-pointer"
        >
          {isRight ? (sidebarCollapsed ? <PanelRightOpen size={17} strokeWidth={2} /> : <PanelRightClose size={17} strokeWidth={2} />) : (sidebarCollapsed ? <PanelLeftOpen size={17} strokeWidth={2} /> : <PanelLeftClose size={17} strokeWidth={2} />)}
        </button>
      </div>

      <NavItem to="/" icon={House} label={t("nav.home")} collapsed={sidebarCollapsed} />
      <NavItem to="/stations" icon={Radio} label={t("nav.stations")} collapsed={sidebarCollapsed} />
      <NavItem to="/search" icon={Search} label={t("nav.search")} collapsed={sidebarCollapsed} />
      {sidebarCollapsed
        ? <ProviderNavPopover kind="liked" label={t("nav.liked")} collapsed className="grid h-10 w-full shrink-0 place-items-center text-text-3 transition-colors hover:text-text-1" />
        : <div className="flex items-center gap-1"><div className="min-w-0 flex-1"><NavItem to="/liked" icon={Heart} label={t("nav.liked")} /></div><button type="button" aria-label={likedNavCollapsed ? t("common.showMore", "Show more") : t("common.showLess", "Show less")} title={likedNavCollapsed ? t("common.showMore", "Show more") : t("common.showLess", "Show less")} aria-expanded={!likedNavCollapsed} onClick={() => useConfig.getState().update({ likedNavCollapsed: !likedNavCollapsed })} className="grid h-8 w-7 shrink-0 place-items-center text-text-3 hover:text-text-1"><ChevronDown size={14} className={cn("transition-transform", !likedNavCollapsed && "rotate-180")} /></button></div>}

      {!sidebarCollapsed && !likedNavCollapsed && (
        <div className="ml-3 flex flex-col gap-0.5 border-l border-white/10 pl-2 my-1 animate-in fade-in duration-150">
          {[
            ["yandex", t("search.yandex")],
            ["soundcloud", t("search.soundcloud")],
            ["spotify", "Spotify"],
            ["deezer", "Deezer"],
            ["ytmusic", "YouTube Music"],
            ["vk", "VK Музыка"],
            ["local", t("liked.localSection", "Локальные")],
          ].map(([provider, label]) => (
            <NavItem key={provider} to={`/liked/${provider}`} icon={Heart} label={label} provider={provider as Track["provider"]} />
          ))}
        </div>
      )}

      {/* Dedicated Playlists navigation item */}
      {sidebarCollapsed
        ? <ProviderNavPopover kind="playlists" label={t("nav.playlists", "Playlists")} collapsed className="grid h-10 w-full shrink-0 place-items-center text-text-3 transition-colors hover:text-text-1" />
        : <div className="flex items-center gap-1"><div className="min-w-0 flex-1"><NavItem to="/playlists" icon={ListMusic} label={t("nav.playlists", "Playlists")} /></div><button type="button" aria-label={playlistsNavCollapsed ? t("common.showMore", "Show more") : t("common.showLess", "Show less")} title={playlistsNavCollapsed ? t("common.showMore", "Show more") : t("common.showLess", "Show less")} aria-expanded={!playlistsNavCollapsed} onClick={() => useConfig.getState().update({ playlistsNavCollapsed: !playlistsNavCollapsed })} className="grid h-8 w-7 shrink-0 place-items-center text-text-3 hover:text-text-1"><ChevronDown size={14} className={cn("transition-transform", !playlistsNavCollapsed && "rotate-180")} /></button></div>}
      {!sidebarCollapsed && !playlistsNavCollapsed && (
        <div className="ml-3 flex flex-col gap-0.5 border-l border-white/10 pl-2 my-1 animate-in fade-in duration-150">
          {[
            ["yandex", t("search.yandex")],
            ["soundcloud", t("search.soundcloud")],
            ["spotify", "Spotify"],
            ["deezer", "Deezer"],
            ["ytmusic", "YouTube Music"],
            ["vk", "VK Музыка"],
          ].map(([provider, label]) => (
            <NavItem key={provider} to={`/playlists/${provider}`} icon={ListMusic} label={label} provider={provider as Track["provider"]} />
          ))}
        </div>
      )}
      <NavItem
        to="/local"
        icon={HardDrive}
        label={t("nav.local", "Local Files")}
        collapsed={sidebarCollapsed}
      />

      {/* Pinned Playlists in Sidebar */}
      {pinnedPlaylists.length > 0 && (
        <div className="mt-4 flex flex-col gap-0.5 w-full">
          {sidebarCollapsed ? (
            <div className="my-1 h-[1px] w-6 bg-white/10 mx-auto" />
          ) : (
            pinHeading(t("nav.pinnedPlaylists", "Pinned Playlists"), "playlists")
          )}
          {!playlistsHidden && pinnedPlaylists.map((p, idx) => (
            <div
              key={`${p.provider}-${p.id}`}
              draggable={!sidebarCollapsed}
              onDragStart={(e) => {
                if (sidebarCollapsed) return;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", `playlist:${idx}`);
                setDraggedPlaylistIndex(idx);
              }}
              onDragOver={(e) => {
                if (sidebarCollapsed) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setDragOverPlaylistIndex(idx);
              }}
              onDragLeave={() => {
                setDragOverPlaylistIndex((cur) => (cur === idx ? null : cur));
              }}
              onDrop={(e) => {
                if (sidebarCollapsed) return;
                e.preventDefault();
                if (draggedPlaylistIndex !== null && draggedPlaylistIndex !== idx) {
                  movePlaylist(draggedPlaylistIndex, idx);
                }
                setDraggedPlaylistIndex(null);
                setDragOverPlaylistIndex(null);
              }}
              onDragEnd={() => {
                setDraggedPlaylistIndex(null);
                setDragOverPlaylistIndex(null);
              }}
              className={cn(
                "group relative flex h-10 w-full items-center rounded-lg overflow-hidden text-left transition-all hover:bg-surface-2/60 cursor-pointer",
                !sidebarCollapsed && "cursor-grab active:cursor-grabbing",
                draggedPlaylistIndex === idx && "opacity-40",
                dragOverPlaylistIndex === idx && "border-t-2 border-accent bg-accent/10",
              )}
              onClick={() =>
                navigate(
                  p.provider === "yandex"
                    ? `/playlist/yandex/${p.id}`
                    : p.provider === "spotify"
                      ? `/playlist/spotify/${p.id}`
                      : `/playlist/${p.provider}/${p.id}`,
                )
              }
              onContextMenu={(e) => {
                e.preventDefault();
                void togglePlaylist(p);
              }}
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center">
                <Cover src={p.cover} size={28} rounded="rounded" />
              </div>
              <span className={cn(
                "min-w-0 flex-1 truncate font-syncopate uppercase tracking-wider text-[11px] font-semibold text-text-2 group-hover:text-text-1 transition-opacity duration-150",
                sidebarCollapsed ? "opacity-0 pointer-events-none" : "opacity-100"
              )}>
                {p.title}
              </span>
              {!sidebarCollapsed && (
                <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity gap-0.5 pr-1.5 shrink-0">
                  <button
                    type="button"
                    title="Move up"
                    onClick={(e) => {
                      e.stopPropagation();
                      movePlaylist(idx, idx - 1);
                    }}
                    disabled={idx === 0}
                    className="grid h-5 w-5 place-items-center rounded text-text-3 hover:text-text-1 disabled:opacity-20 cursor-pointer"
                  >
                    <ChevronUp size={12} />
                  </button>
                  <button
                    type="button"
                    title="Move down"
                    onClick={(e) => {
                      e.stopPropagation();
                      movePlaylist(idx, idx + 1);
                    }}
                    disabled={idx === pinnedPlaylists.length - 1}
                    className="grid h-5 w-5 place-items-center rounded text-text-3 hover:text-text-1 disabled:opacity-20 cursor-pointer"
                  >
                    <ChevronDown size={12} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Local albums */}
      <div className={cn("mt-4 flex flex-col gap-0.5 w-full")}>
        {sidebarCollapsed ? (
          <div className="my-1 h-[1px] w-6 bg-white/10 mx-auto" />
        ) : (
          <div className="flex items-center justify-between px-3 pb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-3">
              {t("nav.albums")}
            </span>
            <button
              onClick={() => navigate("/albums/new")}
              title={t("albums.new")}
              aria-label={t("albums.new")}
              className="grid h-5 w-5 place-items-center rounded text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1 cursor-pointer"
            >
              <Plus size={13} />
            </button>
          </div>
        )}
        <div className="flex flex-col gap-0.5 w-full">
          {albums.map((album) => (
            <button
              key={album.id}
              onClick={() => navigate(`/album/${album.id}`)}
              title={`${album.name} (${album.tracks.length})`}
              className="flex h-10 shrink-0 w-full items-center rounded-lg text-left transition-colors hover:bg-surface-2/60 cursor-pointer overflow-hidden"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center">
                <Cover src={album.cover} size={28} rounded="rounded" />
              </div>
              <span className={cn(
                "min-w-0 flex-1 truncate font-syncopate uppercase tracking-wider text-[11px] font-semibold text-text-2 hover:text-text-1 transition-opacity duration-150",
                sidebarCollapsed ? "opacity-0 pointer-events-none" : "opacity-100"
              )}>
                {album.name}
              </span>
              {!sidebarCollapsed && (
                <span className="text-[11px] tabular-nums text-text-3 pr-2.5 shrink-0">{album.tracks.length}</span>
              )}
            </button>
          ))}
          {!sidebarCollapsed && albums.length === 0 && (
            <p className="px-3 py-1.5 text-[12px] leading-relaxed text-text-3">{t("albums.hint")}</p>
          )}
        </div>
      </div>

      {/* Pinned tracks with reordering and drag-and-drop */}
      {(pinVisibility === "sidebar" || pinVisibility === "both") && pinned.length > 0 && (
        <div className="mt-4 flex flex-col gap-0.5 w-full">
          {sidebarCollapsed ? (
            <CollapsedPinnedPopover />
          ) : (
            pinHeading(t("nav.pinned"), "tracks")
          )}
          {!sidebarCollapsed && !tracksHidden && (pinGroupByService || pinsCollapsible) ? (
            <div className="flex flex-col gap-2.5">
              {serviceGroups.map((group) => {
                const groupItems = pinned
                  .map((track, idx) => ({ track, idx }))
                  .filter(({ track }) => group.match(track.provider));
                if (groupItems.length === 0) return null;
                return (
                  <div key={group.key} className="flex flex-col gap-0.5">
                    <button type="button" disabled={!pinsCollapsible} aria-expanded={!collapsedServices?.[group.key]} onClick={() => updateConfig({ pinnedServiceCollapsed: { ...collapsedServices, [group.key]: !collapsedServices?.[group.key] } })} className="px-3 py-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-text-3/80 hover:text-text-1">
                      <ProviderBadge provider={group.key as any} className="h-3 w-3" />
                      <span className="truncate">{group.label}</span>
                      <span className="text-text-3/50 font-normal">({groupItems.length})</span>
                      {pinsCollapsible && <ChevronDown size={12} className={cn("ml-auto transition-transform", !collapsedServices?.[group.key] && "rotate-180")} />}
                    </button>
                    {(!pinsCollapsible || !collapsedServices?.[group.key]) && groupItems.map(({ track, idx }) => renderPinnedTrack(track, idx))}
                  </div>
                );
              })}
            </div>
          ) : !sidebarCollapsed && !tracksHidden ? (
            <div className="flex flex-col gap-0.5 w-full">
              {pinned.map((track, i) => renderPinnedTrack(track, i))}
            </div>
          ) : null}
        </div>
      )}

      {/* Bottom section: Settings, Stats & Account */}
      <div className="mt-auto flex flex-col gap-1 pt-3 border-t border-white/5 w-full">
        <NavItem
          to="/settings"
          icon={Settings}
          label={t("nav.settings")}
          collapsed={sidebarCollapsed}
        />
        <NavItem
          to="/stats"
          icon={Activity}
          label={t("nav.stats")}
          collapsed={sidebarCollapsed}
        />
        <SidebarAccount collapsed={sidebarCollapsed} />
      </div>
    </aside>
  );
}

export function Sidebar() {
  const location = useLocation();

  if (location.pathname.startsWith("/settings")) {
    return <SettingsSidebar />;
  }

  return <MainSidebar />;
}
