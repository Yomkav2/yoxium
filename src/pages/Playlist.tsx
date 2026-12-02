import { ArrowLeft, ArrowUpDown, Download, ListMusic, Loader2, Play, Search as SearchIcon, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { useToast } from "../lib/albums";
import { errorKey, ipc } from "../lib/ipc";
import { usePlayer } from "../lib/player";
import type { PlaylistDetail } from "../lib/types";
import { cn } from "../lib/format";
import { Cover } from "../components/Cover";
import { EmptyState, ErrorNote } from "../components/EmptyState";
import { CenteredSpinner } from "../components/Spinner";
import { TrackCollection } from "../components/TrackCollection";
import { communityError, useSharedPlaylists } from "../lib/community";
import { moveItem } from "../lib/useTrackReorder";

export function PlaylistPage() {
  const { t } = useTranslation();
  const { provider = "", id = "" } = useParams();
  const navigate = useNavigate();
  const playQueue = usePlayer((s) => s.playQueue);
  const [detail, setDetail] = useState<PlaylistDetail | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("common.error");
  const [downloading, setDownloading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState<"default" | "name" | "artist" | "duration" | "date" | "added">("default");
  const [sortAsc, setSortAsc] = useState(true);
  const toast = useToast((s) => s.show);
  const removeShared = useSharedPlaylists((s) => s.remove);

  const handleDownloadZip = async () => {
    if (!detail || detail.tracks.length === 0 || downloading) return;
    setDownloading(true);
    toast(t("playlist.downloading", "Downloading playlist archive…"));
    try {
      const path = await ipc<string>("download_playlist_zip", {
        title: detail.meta.title || "playlist",
        tracks: detail.tracks,
      });
      toast(t("menu.savedTo", { path }));
    } catch {
      toast(t("common.error", "Failed to download playlist archive"));
    } finally {
      setDownloading(false);
    }
  };

  const load = useCallback(async () => {
    setPhase("loading");
    try {
      const d = await ipc<PlaylistDetail>("get_playlist", { provider, id });
      setDetail(d);
      setPhase("ready");
    } catch (err) {
      setError(errorKey(err));
      setPhase("error");
    }
  }, [provider, id]);

  useEffect(() => {
    void load();
  }, [load]);

  const processedTracks = useMemo(() => {
    if (!detail) return [];
    let list = detail.tracks;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((t) =>
        t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
      );
    }
    if (sortField !== "default") {
      list = [...list].sort((a, b) => {
        let diff = 0;
        if (sortField === "name") diff = a.title.localeCompare(b.title);
        else if (sortField === "artist") diff = a.artist.localeCompare(b.artist);
        else if (sortField === "duration") diff = a.durationMs - b.durationMs;
        else if (sortField === "date") diff = (Date.parse(a.releaseDate ?? "") || 0) - (Date.parse(b.releaseDate ?? "") || 0);
        else if (sortField === "added") diff = detail.tracks.indexOf(a) - detail.tracks.indexOf(b);
        return sortAsc ? diff : -diff;
      });
    }
    return list;
  }, [detail, searchQuery, sortField, sortAsc]);

  const reorderPlaylist = (from: number, to: number) => {
    if (!detail || searchQuery.trim() || sortField !== "default") return;
    const tracks = moveItem(detail.tracks, from, to);
    setDetail({ ...detail, tracks });
    void ipc("playlist_reorder_tracks", { provider, id, trackKeys: tracks.map((track) => `${track.provider}:${track.id}`) })
      .catch(() => { toast(t("common.error")); void load(); });
  };

  if (phase === "loading") return <CenteredSpinner />;
  if (phase === "error") {
    return (
      <div className="p-6">
        <ErrorNote message={t(error)} onRetry={() => void load()} />
      </div>
    );
  }
  if (!detail) return <EmptyState icon={ListMusic} title={t("playlist.notFound")} />;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in">
      <div>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 rounded-lg bg-surface-2/80 hover:bg-surface-3 border border-white/10 px-3 py-1.5 text-xs font-semibold text-text-2 hover:text-white transition-colors"
          title={t("common.back", "Back")}
        >
          <ArrowLeft size={14} />
          <span>{t("common.back", "Back")}</span>
        </button>
      </div>

      <header className="flex flex-col sm:flex-row items-center sm:items-end text-center sm:text-left gap-4 sm:gap-5">
        <div className="relative h-32 w-32 sm:h-40 sm:w-40 shrink-0">
          <Cover src={detail.meta.cover} size={160} rounded="rounded-xl" className="h-full w-full object-cover shadow-[0_16px_44px_-16px_rgba(0,0,0,0.9)]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-3 pb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-2">
            {detail.meta.provider === "local"
              ? t("sharing.importedPlaylist")
              : detail.meta.provider === "yandex"
                ? t("search.yandex")
                : detail.meta.provider === "spotify"
                  ? "Spotify"
                  : detail.meta.provider === "deezer"
                    ? "Deezer"
                    : detail.meta.provider === "ytmusic"
                      ? "YouTube Music"
                      : detail.meta.provider === "vk"
                        ? "VK Музыка"
                        : t("search.soundcloud")}
          </span>
          <h1 className="font-syncopate uppercase tracking-wider break-words text-2xl md:text-3xl font-bold text-text-1">
            {detail.meta.title}
          </h1>
          <p className="text-sm text-text-2">
            {detail.tracks.length} {t("home.tracks")}
          </p>
          {provider === "local" && id.startsWith("share-") && <button type="button" onClick={() => void removeShared(id).then(() => navigate('/playlists')).catch(error => toast(t(communityError(error))))} className="flex w-fit items-center gap-2 rounded-lg border border-white/10 bg-surface-2 px-3 py-2 text-xs text-text-2 hover:text-text-1"><Trash2 size={14}/>{t('sharing.removePlaylist')}</button>}
          {detail.tracks.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <button
                onClick={() => playQueue(processedTracks, 0, detail.meta.title)}
                className="flex items-center gap-2 rounded-full bg-text-1 px-5 py-2 text-sm font-semibold text-black raised transition-transform hover:scale-[1.03]"
              >
                <Play size={15} fill="currentColor" strokeWidth={0} />
                {t("playlist.play")}
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadZip}
                title={t("playlist.downloadZip", "Download playlist (.zip)")}
                className="flex items-center gap-2 rounded-full bg-surface-2 hover:bg-surface-3 px-4 py-2 text-sm font-medium text-text-1 border border-white/10 raised transition-colors disabled:opacity-50"
              >
                {downloading ? <Loader2 size={15} className="animate-spin text-accent" /> : <Download size={15} />}
                <span>{downloading ? t("playlist.downloading", "Downloading…") : t("playlist.downloadZip", "Download (.zip)")}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Filter & Sort Toolbar */}
      {detail.tracks.length > 5 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <SearchIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("playlist.searchPlaceholder", "Filter tracks…")}
              className="h-9 w-full rounded-xl bg-surface-2 pl-9 pr-8 text-xs text-text-1 placeholder:text-text-3 outline-none border border-white/10 focus:border-white/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-3 hover:text-white"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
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
        </div>
      )}

      <TrackCollection tracks={processedTracks} onReorder={!searchQuery.trim() && sortField === "default" ? reorderPlaylist : undefined} />
    </div>
  );
}
