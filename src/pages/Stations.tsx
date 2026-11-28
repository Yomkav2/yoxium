import { useEffect, useState } from "react";
import { ChevronDown, Radio } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ipc } from "../lib/ipc";
import { useConfig } from "../lib/config";
import type { StationGroup } from "../lib/stations";
import { Cover } from "../components/Cover";
import { TrackList } from "../components/TrackList";
import type { Track } from "../lib/types";
import { CenteredSpinner } from "../components/Spinner";
import { EmptyState, ErrorNote } from "../components/EmptyState";

const GENRES = ["all-genres", "hip-hop", "electronic", "pop", "rock", "trap", "house", "indie", "ambient", "metal", "r-n-b", "alternative-hip-hop", "dubstep", "folk", "alternative-rock", "hardcore", "reggae", "latin", "downtempo", "dancehall"];
export function Stations() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const token = useConfig((s) => s.config.soundcloudToken);
  const [groups, setGroups] = useState<StationGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(false);
    void ipc<StationGroup[]>("soundcloud_mixed_selections").then((result) => {
      if (!cancelled) setGroups(result);
    }).catch(() => { if (!cancelled) setError(true); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, retry]);
  return <div className="flex flex-col gap-5 p-4 sm:p-6 fade-in">
    <h1 className="font-syncopate uppercase text-2xl font-bold text-text-1">{t("nav.stations")}</h1>
    <p className="text-sm text-text-3">{t("stations.hint")}</p>
    {!token && <p className="text-sm text-text-2">{t("stations.connectHint")}</p>}
    {loading ? <CenteredSpinner /> : error ? <ErrorNote message={t("common.error")} onRetry={() => setRetry((value) => value + 1)} /> : groups.length === 0 ? <EmptyState icon={Radio} title={t("stations.empty")} /> : groups.map((group) => <details key={group.id} open className="group rounded-xl border border-white/10 glass-surface bg-surface-1 p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-text-1"><span>{group.title} <span className="ml-2 text-text-3">{group.playlists.length}</span></span><ChevronDown size={16} className="transition-transform group-open:rotate-180" /></summary>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">{group.playlists.map((playlist) => <button key={`${playlist.provider}:${playlist.id}`} type="button" onClick={() => navigate(`/playlist/soundcloud/${encodeURIComponent(playlist.id)}`)} className="flex min-w-0 flex-col gap-2 rounded-lg p-2 text-left hover:bg-surface-2">
        <Cover src={playlist.cover} rounded="rounded-lg" className="aspect-square h-auto w-full" /><span className="line-clamp-2 text-sm font-medium text-text-1">{playlist.title}</span><span className="text-xs text-text-3">{playlist.trackCount > 0 ? `${playlist.trackCount} ${t("home.tracks")}` : t("stations.station")}</span>
      </button>)}</div>
    </details>)}
    {!groups.some((group) => group.id.includes("trending-by-genre")) && <details open className="group rounded-xl border border-white/10 glass-surface bg-surface-1 p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-text-1">{t("stations.trending")}<ChevronDown size={16} className="transition-transform group-open:rotate-180" /></summary>
      <div className="mt-3 flex flex-wrap gap-2">{GENRES.map((genre) => <button key={genre} type="button" className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-text-2 hover:bg-surface-3 hover:text-text-1" onClick={() => navigate(`/stations/genre/${genre}`)}>{genre === "all-music" || genre === "all-genres" ? t("stations.allGenres") : genre.replaceAll("-", " ")}</button>)}</div>
    </details>}
  </div>;
}

export function GenreStation({ genre }: { genre: string }) {
  const { t } = useTranslation();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false; setTracks(null); setError(false);
    void ipc<Track[]>("soundcloud_chart_genre", { genre, limit: 100 }).then((result) => { if (!cancelled) setTracks(result); }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [genre, retry]);
  return <div className="flex flex-col gap-5 p-4 sm:p-6 fade-in"><h1 className="font-syncopate uppercase text-xl font-bold text-text-1">{t("stations.trending")} · {genre === "all-music" || genre === "all-genres" ? t("stations.allGenres") : genre.replaceAll("-", " ")}</h1>{error ? <ErrorNote message={t("home.chartError")} onRetry={() => setRetry((value) => value + 1)} /> : tracks === null ? <CenteredSpinner /> : <TrackList tracks={tracks} />}</div>;
}
