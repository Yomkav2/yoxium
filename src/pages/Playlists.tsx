import { ListMusic, Pin, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Cover } from "../components/Cover";
import { CenteredSpinner } from "../components/Spinner";
import { ProviderBadge } from "../components/ProviderBadge";
import { useLibrary, useYandex } from "../lib/library";
import { usePinned } from "../lib/pinned";
import type { PlaylistMeta } from "../lib/types";
import { cn } from "../lib/format";
import { useSharedPlaylists } from "../lib/community";
import { useParams } from "react-router";
import { ipc } from "../lib/ipc";

export function PlaylistsPage() {
  const { t } = useTranslation();
  const { provider: routeProvider } = useParams();
  const navigate = useNavigate();
  const feed = useLibrary((s) => s.feed);
  const state = useLibrary((s) => s.state);
  const load = useLibrary((s) => s.load);
  const yandex = useYandex((s) => s.status);
  const togglePlaylist = usePinned((s) => s.togglePlaylist);
  const isPlaylistPinned = usePinned((s) => s.isPlaylistPinned);
  const imported = useSharedPlaylists((s) => s.playlists);
  const loadImported = useSharedPlaylists((s) => s.load);
  useEffect(() => { void loadImported().catch(() => {}); }, [loadImported]);

  const validProviders = ["all", "yandex", "soundcloud", "spotify", "deezer", "ytmusic", "vk"] as const;
  type PlaylistProvider = typeof validProviders[number];
  const initialTab: PlaylistProvider = validProviders.includes(routeProvider as PlaylistProvider) ? routeProvider as PlaylistProvider : "all";
  const [activeTab, setActiveTab] = useState<PlaylistProvider>(initialTab);
  useEffect(() => { setActiveTab(initialTab); }, [initialTab]);
  const [providerPlaylists, setProviderPlaylists] = useState<PlaylistMeta[] | null>(null);
  const [providerLoading, setProviderLoading] = useState(false);
  useEffect(() => {
    if (activeTab === "all") { setProviderPlaylists(null); setProviderLoading(false); return; }
    let current = true;
    setProviderPlaylists(null);
    setProviderLoading(true);
    void ipc<PlaylistMeta[]>("provider_playlists", { provider: activeTab })
      .then((items) => { if (current) setProviderPlaylists(items); })
      .catch(() => { if (current) setProviderPlaylists([]); })
      .finally(() => { if (current) setProviderLoading(false); });
    return () => { current = false; };
  }, [activeTab]);

  useEffect(() => {
    if (!feed && state === "idle") {
      void load();
    }
  }, [feed, state, load]);

  const yandexPlaylists = yandex ? (feed?.yandex?.playlists ?? []) : [];
  const soundcloudPlaylists = feed?.soundcloudPlaylists ?? [];
  const spotifyPlaylists = feed?.spotifyPlaylists ?? [];
  const deezerPlaylists = feed?.deezerPlaylists ?? [];
  const vkPlaylists = feed?.vkPlaylists ?? [];

  const allPlaylists: PlaylistMeta[] = [
    ...yandexPlaylists,
    ...soundcloudPlaylists,
    ...spotifyPlaylists,
    ...deezerPlaylists,
    ...vkPlaylists,
    ...imported,
  ];

  const displayedPlaylists = (activeTab === "all" ? allPlaylists : providerPlaylists ?? []).filter((p) => {
    if (activeTab === "yandex") return p.provider === "yandex";
    if (activeTab === "soundcloud") return p.provider === "soundcloud";
    if (activeTab === "spotify") return p.provider === "spotify";
    if (activeTab === "deezer") return p.provider === "deezer";
    if (activeTab === "ytmusic") return p.provider === "ytmusic";
    if (activeTab === "vk") return p.provider === "vk";
    return true;
  });

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in pb-16">
      {/* Header */}
      <header className="flex flex-col sm:flex-row items-center sm:items-end text-center sm:text-left gap-4 sm:gap-5">
        <div className="grid h-28 w-28 sm:h-36 sm:w-36 shrink-0 place-items-center rounded-md border border-accent/40 bg-surface-1 text-accent">
          <ListMusic size={52} className="sm:w-16 sm:h-16" strokeWidth={1.8} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-3">
            Library
          </span>
          <h1 className="font-syncopate uppercase text-2xl md:text-3xl font-extrabold tracking-wider text-text-1">
            {t("nav.playlists", "Playlists")}
          </h1>
          <p className="text-sm text-text-2">
            {allPlaylists.length} {t("home.tracks", "playlists available")}
          </p>
          <button type="button" onClick={() => navigate('/playlists/import')} className="w-fit rounded-lg border border-white/10 bg-surface-2 px-3 py-2 text-xs text-text-1 hover:bg-surface-3">{t('sharing.importLink')}</button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-white/5 pb-3 overflow-x-auto scrollbar-none">
        {(
          [
            ["all", t("common.all", "All")],
            ["yandex", "Yandex Music"],
            ["soundcloud", "SoundCloud"],
            ["spotify", "Spotify"],
            ["deezer", "Deezer"],
            ["ytmusic", "YouTube Music"],
            ["vk", "VK Музыка"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={cn(
              "h-8 shrink-0 rounded-md border px-3.5 text-xs font-semibold transition-colors",
              activeTab === key
                ? "border-accent/50 bg-accent/10 text-accent font-bold"
                : "border-white/10 bg-transparent text-text-2 hover:border-accent/40 hover:text-text-1"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {providerLoading || (activeTab === "all" && state === "loading" && allPlaylists.length === 0) ? (
        <CenteredSpinner />
      ) : displayedPlaylists.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-center text-text-3">
          <ListMusic size={40} className="mb-3 opacity-40" />
          <p className="text-sm">{t("home.empty")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
          {displayedPlaylists.map((p) => {
            const isPinned = isPlaylistPinned(p);
            const targetUrl = `/playlist/${p.provider}/${p.id}`;

            return (
              <div
                key={`${p.provider}-${p.id}`}
                className="group relative flex flex-col gap-3 rounded-md border border-white/10 bg-surface-1 p-3 text-left transition-colors hover:border-accent/40 hover:bg-accent/[0.04]"
                onContextMenu={(e) => {
                  e.preventDefault();
                  void togglePlaylist(p);
                }}
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-lg">
                  <Cover src={p.cover} rounded="rounded-lg" className="h-full w-full object-cover" />
                  <ProviderBadge
                    provider={p.provider}
                    className="absolute top-2 left-2 z-10 bg-black/75 shadow-sm"
                  />
                  <button
                    onClick={() => navigate(targetUrl)}
                    className="absolute bottom-2 right-2 grid h-9 w-9 translate-y-1 place-items-center rounded-full bg-text-1 text-black opacity-0 shadow-lg transition-all group-hover:translate-y-0 group-hover:opacity-100"
                  >
                    <Play size={15} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void togglePlaylist(p);
                    }}
                    title={isPinned ? t("menu.unpin", "Unpin from sidebar") : t("menu.pin", "Pin to sidebar")}
                    className={cn(
                      "absolute top-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-black/75 transition-all",
                      isPinned ? "text-accent opacity-100" : "text-white/70 opacity-0 group-hover:opacity-100 hover:text-white"
                    )}
                  >
                    <Pin size={13} fill={isPinned ? "currentColor" : "none"} />
                  </button>
                </div>

                <div className="min-w-0 cursor-pointer" onClick={() => navigate(targetUrl)}>
                  <p className="block truncate text-xs font-semibold text-text-1 group-hover:text-accent transition-colors">
                    {p.title}
                  </p>
                  <p className="mt-1 text-[11px] text-text-3">
                    {p.trackCount} {t("home.tracks", "tracks")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
