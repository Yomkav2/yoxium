import { ArrowUpDown, Download, Heart, Link2, Loader2, Pin, Play, Search as SearchIcon, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../lib/albums";
import { useConfig } from "../lib/config";
import { errorKey, ipc } from "../lib/ipc";
import { useYandex } from "../lib/library";
import { useLikes } from "../lib/likes";
import { usePinned } from "../lib/pinned";
import { usePlayer } from "../lib/player";
import type { Track } from "../lib/types";
import { EmptyState, ErrorNote } from "../components/EmptyState";
import { CenteredSpinner } from "../components/Spinner";
import { TrackCollection, TrackViewButtons } from "../components/TrackCollection";
import { ProviderBadge } from "../components/ProviderBadge";
import { cn } from "../lib/format";
import { useYoxiumAuth } from "../lib/yoxiumAuth";
import { communityError } from "../lib/community";
import { useNavigate, useParams } from "react-router";

type ProviderFilter = "all" | "yandex" | "soundcloud" | "spotify" | "deezer" | "ytmusic" | "vk" | "local";

export function Liked() {
  const { t } = useTranslation();
  const { provider: routeProvider } = useParams();
  const navigate = useNavigate();
  const config = useConfig((s) => s.config);
  const configLoaded = useConfig((s) => s.loaded);
  const validProviders: ProviderFilter[] = ["all", "yandex", "soundcloud", "spotify", "deezer", "ytmusic", "vk", "local"];
  const initialFilter = validProviders.includes(routeProvider as ProviderFilter) ? routeProvider as ProviderFilter : "all";
  const yandex = useYandex((s) => s.status);
  const yandexSet = useLikes((s) => s.yandexSet);
  const scTracks = useLikes((s) => s.scTracks);
  const scSet = useLikes((s) => s.scSet);
  const scAuthed = useLikes((s) => s.scAuthed);
  const spTracks = useLikes((s) => s.spTracks);
  const spSet = useLikes((s) => s.spSet);
  const spError = useLikes((s) => s.spError);
  const spAuthed = useLikes((s) => s.spAuthed);
  const dzTracks = useLikes((s) => s.dzTracks);
  const dzSet = useLikes((s) => s.dzSet);
  const dzAuthed = useLikes((s) => s.dzAuthed);
  const vkTracks = useLikes((s) => s.vkTracks);
  const vkSet = useLikes((s) => s.vkSet);
  const vkAuthed = useLikes((s) => s.vkAuthed);
  const vkError = useLikes((s) => s.vkError);
  const ytmTracks = useLikes((s) => s.ytmTracks);
  const ytmSet = useLikes((s) => s.ytmSet);
  const ytmAuthed = useLikes((s) => s.ytmAuthed);
  const localLiked = useLikes((s) => s.local);
  const localSet = useLikes((s) => s.localSet);
  const loadedProviders = useLikes((s) => s.loadedProviders);
  const likesLoaded = useLikes((s) => s.loaded);
  const pinned = usePinned((s) => s.tracks);
  const pinVisibility = useConfig((s) => s.config.pinVisibility);
  const playQueue = usePlayer((s) => s.playQueue);

  const [liked, setLiked] = useState<Track[] | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("common.error");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ProviderFilter>(initialFilter);
  const [sortField, setSortField] = useState<"default" | "name" | "artist" | "duration" | "date" | "added">("default");
  const [searchField, setSearchField] = useState<"title" | "artist">("title");
  const [sortAsc, setSortAsc] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const premium = useYoxiumAuth((s) => s.user?.hasPremium === true);
  const toast = useToast((s) => s.show);
  const shareLikes = async () => {
    if (sharing || !premium || !["yandex", "soundcloud", "spotify"].includes(activeFilter)) return;
    const tracks = shareTracks;
    setSharing(true);
    try {
      const result = await ipc<{url: string; copied?: boolean}>("shared_publish", {provider: activeFilter, tracks});
      if (!result.copied) await navigator.clipboard.writeText(result.url);
      toast(t("sharing.copied"));
    } catch (error) {
      if (["sharing.loginRequired", "sharing.sessionExpired", "sharing.premiumRequired"].includes(communityError(error))) void useYoxiumAuth.getState().load();
      toast(t(communityError(error)));
    }
    finally { setSharing(false); }
  };

  const handleDownloadZip = async () => {
    if (visibleTracks.length === 0 || downloading) return;
    setDownloading(true);
    toast(t("playlist.downloading", "Downloading tracks archive…"));
    try {
      const path = await ipc<string>("download_playlist_zip", {
        title: "Liked Songs",
        tracks: visibleTracks,
      });
      toast(t("menu.savedTo", { path }));
    } catch {
      toast(t("common.error", "Failed to download tracks archive"));
    } finally {
      setDownloading(false);
    }
  };

  const load = useCallback(async () => {
    setPhase("loading");
    try {
      const list = yandex && (activeFilter === "all" || activeFilter === "yandex")
        ? await ipc<Track[]>("get_liked").catch(() => [] as Track[])
        : [];
      setLiked(list);
      setPhase("ready");
    } catch (err) {
      setError(errorKey(err));
      setPhase("error");
    }
  }, [yandex, activeFilter]);

  useEffect(() => { setActiveFilter(initialFilter); }, [initialFilter]);

  useEffect(() => {
    if ((routeProvider && routeProvider !== "all") || !configLoaded || !likesLoaded) return;
    const counts: Record<Exclude<ProviderFilter, "all">, number> = {
      yandex: yandexSet.size,
      soundcloud: scTracks.length,
      spotify: spTracks.length,
      deezer: dzTracks.length,
      ytmusic: ytmTracks.length,
      vk: vkTracks.length,
      local: localLiked.length,
    };
    const configured = config.likedDefaultProvider;
    const saved = window.localStorage.getItem("yoxium_last_liked_provider") as Exclude<ProviderFilter, "all"> | null;
    const provider = configured && configured !== "auto"
      ? configured
      : saved && Object.hasOwn(counts, saved)
        ? saved
        : (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] as Exclude<ProviderFilter, "all"> | undefined) ?? "yandex";
    navigate(`/liked/${provider}`, { replace: true });
  }, [routeProvider, configLoaded, likesLoaded, config.likedDefaultProvider, yandexSet, scTracks, spTracks, dzTracks, ytmTracks, vkTracks, localLiked, navigate]);

  useEffect(() => {
    if (routeProvider && validProviders.includes(routeProvider as ProviderFilter) && routeProvider !== "all") {
      window.localStorage.setItem("yoxium_last_liked_provider", routeProvider);
    }
  }, [routeProvider]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void useLikes.getState().load(); }, []);

  // All liked tracks from every source
  const allTracks: Track[] = useMemo(
    () => [
      ...(liked ?? []),
      ...(scAuthed ? scTracks : []),
      ...(spAuthed ? spTracks : []),
      ...(dzAuthed ? dzTracks : []),
      ...(vkAuthed ? vkTracks : []),
      ...(ytmAuthed ? ytmTracks : []),
      ...localLiked,
    ],
    [liked, scTracks, scAuthed, spTracks, spAuthed, dzTracks, dzAuthed, vkTracks, vkAuthed, ytmTracks, ytmAuthed, localLiked],
  );

  const shareTracks = useMemo(
    () =>
      allTracks.filter(
        (track) =>
          track.provider === activeFilter &&
          (track.provider === "yandex"
            ? yandexSet.has(track.id)
            : track.provider === "soundcloud"
              ? scSet.has(track.id)
              : track.provider === "spotify"
                ? spSet.has(track.id)
                : track.provider === "deezer"
                  ? dzSet.has(track.id)
                  : track.provider === "vk"
                    ? vkSet.has(track.id)
                    : track.provider === "ytmusic"
                      ? ytmSet.has(track.id)
                      : false),
      ),
    [activeFilter, allTracks, yandexSet, scSet, spSet, dzSet, vkSet, ytmSet],
  );

  const visibleTracks: Track[] = useMemo(() => {
    const filtered = allTracks.filter((t) => {
      // 1. Check if track is actually liked with O(1) set lookups
      const isLiked =
        t.provider === "yandex"
          ? yandexSet.has(t.id)
          : t.provider === "soundcloud" && scAuthed
            ? scSet.has(t.id)
            : t.provider === "spotify" && spAuthed
              ? spSet.has(t.id)
              : t.provider === "deezer" && dzAuthed
                ? dzSet.has(t.id)
                : t.provider === "vk" && vkAuthed
                  ? vkSet.has(t.id)
                  : t.provider === "ytmusic" && ytmAuthed
                    ? ytmSet.has(t.id)
                    : localSet.has(`${t.provider}:${t.id}`);
      if (!isLiked) return false;

      // 2. Filter by provider tab if active
      if (activeFilter === "yandex" && t.provider !== "yandex") return false;
      if (activeFilter === "soundcloud" && t.provider !== "soundcloud") return false;
      if (activeFilter === "spotify" && t.provider !== "spotify") return false;
      if (activeFilter === "deezer" && t.provider !== "deezer") return false;
      if (activeFilter === "ytmusic" && t.provider !== "ytmusic") return false;
      if (activeFilter === "vk" && t.provider !== "vk") return false;
      if (activeFilter === "local" && t.provider !== "local") return false;

      // 3. Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (searchField === "title" ? t.title : t.artist).toLowerCase().includes(q);
      }

      return true;
    });

    if (sortField !== "default") {
      filtered.sort((a, b) => {
        let diff = 0;
        if (sortField === "name") diff = a.title.localeCompare(b.title);
        else if (sortField === "artist") diff = a.artist.localeCompare(b.artist);
        else if (sortField === "duration") diff = a.durationMs - b.durationMs;
        else if (sortField === "date") diff = (Date.parse(a.releaseDate ?? "") || 0) - (Date.parse(b.releaseDate ?? "") || 0);
        else if (sortField === "added") diff = allTracks.indexOf(a) - allTracks.indexOf(b);
        return sortAsc ? diff : -diff;
      });
    }

    return filtered;
  }, [allTracks, yandexSet, scSet, scAuthed, spSet, spAuthed, dzSet, dzAuthed, vkSet, vkAuthed, ytmSet, ytmAuthed, localSet, activeFilter, searchQuery, searchField, sortField, sortAsc]);

  const sections: { key: string; label: string; tracks: Track[] }[] = useMemo(() => [
    {
      key: "yandex",
      label: t("search.yandex"),
      tracks: visibleTracks.filter((tr) => tr.provider === "yandex"),
    },
    {
      key: "soundcloud",
      label: t("search.soundcloud"),
      tracks: visibleTracks.filter((tr) => tr.provider === "soundcloud"),
    },
    {
      key: "spotify",
      label: "Spotify",
      tracks: visibleTracks.filter((tr) => tr.provider === "spotify"),
    },
    {
      key: "deezer",
      label: "Deezer",
      tracks: visibleTracks.filter((tr) => tr.provider === "deezer"),
    },
    {
      key: "ytmusic",
      label: "YouTube Music",
      tracks: visibleTracks.filter((tr) => tr.provider === "ytmusic"),
    },
    {
      key: "vk",
      label: "VK Музыка",
      tracks: visibleTracks.filter((tr) => tr.provider === "vk"),
    },
    {
      key: "local",
      label: t("liked.localSection"),
      tracks: visibleTracks.filter((tr) => tr.provider === "local"),
    },
  ].filter((s) => s.tracks.length > 0), [visibleTracks, t]);

  const showPinned =
    !searchQuery &&
    (pinVisibility === "library" || pinVisibility === "both") &&
    pinned.some((track) => activeFilter === "all" || track.provider === activeFilter);
  const visiblePinned = activeFilter === "all" ? pinned : pinned.filter((track) => track.provider === activeFilter);
  const sourceLoaded = activeFilter === "all" ? likesLoaded : loadedProviders.has(activeFilter);

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in">
      <header className="flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-4 sm:gap-5">
        <div className="grid h-28 w-28 sm:h-40 sm:w-40 shrink-0 place-items-center rounded-md border border-accent/40 bg-surface-1 text-accent">
          <Heart size={44} className="text-accent sm:w-[52px] sm:h-[52px]" fill="currentColor" strokeWidth={0} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-3 pb-1">
          <h1 className="font-syncopate uppercase text-2xl md:text-3xl font-extrabold tracking-wider text-text-1">
            {t("liked.title")}
          </h1>
          <p className="text-sm text-text-2">
            {visibleTracks.length} {t("home.tracks")}
            {!yandex && localLiked.length > 0 && ` · ${t("liked.localSuffix")}`}
          </p>
          {["yandex", "soundcloud", "spotify"].includes(activeFilter) && <button type="button" onClick={() => void shareLikes()} disabled={!premium || sharing || !likesLoaded || phase !== "ready" || !shareTracks.length} title={premium ? t("sharing.copyLink") : t("sharing.premiumRequired")} className="flex w-fit items-center gap-2 rounded-full border border-white/10 bg-surface-2 px-4 py-2 text-sm text-text-1 disabled:cursor-default disabled:opacity-40">{sharing?<Loader2 size={15} className="animate-spin"/>:<Link2 size={15}/>} {t(sharing?"sharing.creatingLink":"sharing.copyLink")}<span className="text-[10px] font-semibold text-accent">Premium</span></button>}
          {visibleTracks.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <button
                onClick={() => playQueue(visibleTracks, 0, "Liked Songs")}
                className="flex items-center gap-2 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-strong"
              >
                <Play size={15} fill="currentColor" strokeWidth={0} />
                {t("playlist.play")}
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadZip}
                title={t("playlist.downloadZip", "Download tracks (.zip)")}
                className="flex items-center gap-2 rounded-md border border-white/10 bg-surface-1 px-4 py-2 text-sm font-medium text-text-1 transition-colors hover:border-accent/50 hover:text-accent disabled:opacity-50"
              >
                {downloading ? <Loader2 size={15} className="animate-spin text-accent" /> : <Download size={15} />}
                <span>{downloading ? t("playlist.downloading", "Downloading…") : t("playlist.downloadZip", "Download (.zip)")}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Filter Chips & Real-time Search */}
      <div className="flex flex-col gap-3 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Source chips */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["yandex", t("search.yandex")],
                ["soundcloud", t("search.soundcloud")],
                ["spotify", "Spotify"],
                ["deezer", "Deezer"],
                ["ytmusic", "YouTube Music"],
                ["vk", "VK Музыка"],
                ["local", t("liked.localSection")],
              ] as const
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={activeFilter === f}
                onClick={() => { setActiveFilter(f); void useLikes.getState().load(); if (f === activeFilter) void load(); }}
                className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center transition-colors",
                  activeFilter === f
                    ? "text-accent"
                    : "text-text-3 hover:text-text-1",
                )}
              >
                <ProviderBadge provider={f} className={f === "yandex" ? "h-6 w-6" : "h-5 w-5"} />
              </button>
            ))}
          </div>

          {/* Real-time search bar */}
          <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="flex shrink-0 items-center gap-2 text-[11px]">
            {(["title", "artist"] as const).map((field) => <button key={field} type="button" aria-pressed={searchField === field} onClick={() => setSearchField(field)} className={cn("whitespace-nowrap transition-colors", searchField === field ? "text-accent" : "text-text-3 hover:text-text-1")}>{t(field === "title" ? "search.byTitle" : "search.byArtist", field === "title" ? "Title" : "Artist")}</button>)}
          </div>
          <div className="relative flex min-w-0 flex-1 items-center sm:w-auto sm:min-w-[220px] sm:max-w-xs">
            <SearchIcon size={14} className="absolute left-3 text-text-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("liked.searchPlaceholder") || "Search liked tracks…"}
              className="h-8 w-full rounded-lg bg-surface-2 pl-8 pr-7 text-xs text-text-1 placeholder:text-text-3 outline-none focus:ring-1 focus:ring-accent"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2 grid h-4 w-4 place-items-center text-text-3 hover:text-text-1"
              >
                <X size={12} />
              </button>
            )}
          </div>
          </div>
        </div>

        {/* Sort controls */}
        {visibleTracks.length > 5 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <span className="text-[11px] font-semibold text-text-3 mr-1 flex items-center gap-1">
              <ArrowUpDown size={12} />
              {t("playlist.sort", "Sort")}:
            </span>
            {(
              [
                ["default", t("playlist.sortDefault", "Default")],
                ["name", t("playlist.sortTitle", "Title")],
                ["artist", t("playlist.sortArtist", "Artist")],
                ["duration", t("playlist.sortDuration", "Duration")],
                ["date", t("playlist.sortReleaseDate", "Release date")],
                ["added", t("playlist.sortAdded", "Date added")],
              ] as const
            ).map(([field, label]) => {
              const active = sortField === field;
              return (
                <button
                  key={field}
                  type="button"
                  onClick={() => {
                    if (active && field !== "default") {
                      setSortAsc(!sortAsc);
                    } else {
                      setSortField(field);
                      setSortAsc(true);
                    }
                  }}
                  className={cn(
                    "h-7 rounded-lg px-2.5 text-xs font-semibold raised transition-colors whitespace-nowrap",
                    active
                      ? "bg-text-1 text-black font-bold"
                      : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                  )}
                >
                  {label}
                  {active && field !== "default" && (
                    <span className="ml-1 text-[10px]">{sortAsc ? "▲" : "▼"}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {showPinned && (
        <section id="section-pinned" className="flex flex-col gap-3 scroll-mt-6">
          <div className="flex h-7 items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-3"><Pin size={12} />{t("nav.pinned")}</h2>
            <TrackViewButtons/>
          </div>
          <TrackCollection tracks={visiblePinned} onPlay={(i) => playQueue(visiblePinned, i)} hideViewSwitch />
        </section>
      )}

      {(phase === "loading" || !sourceLoaded) && <CenteredSpinner />}
      {phase === "error" && <ErrorNote message={t(error)} onRetry={() => void load()} />}
      {vkError && activeFilter === "vk" && <ErrorNote message={vkError} onRetry={() => void useLikes.getState().load()} />}
      {sourceLoaded && spError && (activeFilter === "all" || activeFilter === "spotify") && <ErrorNote message={t(spError)} onRetry={() => void useLikes.getState().load()} />}
      {phase === "ready" && sourceLoaded && !(spError && activeFilter === "spotify") && visibleTracks.length === 0 && (
        <EmptyState icon={Heart} title={searchQuery ? t("search.empty") || "Nothing found" : t("liked.empty")} />
      )}
      {phase === "ready" && sourceLoaded &&
        sections.filter((section) => activeFilter === "all" || section.key === activeFilter).map((section) => (
          <section id={`section-${section.key}`} key={section.key} className="flex flex-col gap-3 scroll-mt-6">
            <div className="flex h-7 items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-3"><span className="truncate">{section.label}</span><span className="shrink-0 text-text-3/60">· {section.tracks.length}</span></h2>
              <TrackViewButtons/>
            </div>
            <TrackCollection tracks={section.tracks} onPlay={(i) => playQueue(section.tracks, i, "Liked Songs")} hideViewSwitch />
          </section>
        ))}
    </div>
  );
}
