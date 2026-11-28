import { ChevronLeft, ChevronRight, Clock, Search as SearchIcon, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Track } from "../lib/types";
import { errorKey, ipc } from "../lib/ipc";
import { EmptyState, ErrorNote } from "../components/EmptyState";
import { CenteredSpinner } from "../components/Spinner";
import { TrackList } from "../components/TrackList";
import { ProviderBadge } from "../components/ProviderBadge";
import { cn } from "../lib/format";

type Phase = "idle" | "loading" | "ready" | "error";
type Provider = Track["provider"];
type SearchField = "title" | "artist";
const providers: { id: Provider; label: string }[] = [
  { id: "yandex", label: "search.yandex" }, { id: "soundcloud", label: "search.soundcloud" },
  { id: "spotify", label: "Spotify" }, { id: "deezer", label: "Deezer" },
  { id: "ytmusic", label: "YouTube Music" }, { id: "vk", label: "VK Музыка" },
];
const RECENT_SEARCHES_KEY = "yoxium_recent_searches";

function loadRecentSearches(): string[] {
  try { const raw = localStorage.getItem(RECENT_SEARCHES_KEY); return raw ? JSON.parse(raw) : []; } catch { return []; }
}
function saveRecentSearches(list: string[]) { try { localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list)); } catch {} }

export function Search() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorKeyStr, setErrorKeyStr] = useState("common.error");
  const [selectedProviders, setSelectedProviders] = useState<Provider[]>([]);
  const [field, setField] = useState<SearchField>("title");
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const run = async (q: string, targetPage = 0) => {
    const trimmed = q.trim();
    if (!trimmed || selectedProviders.length === 0) return;
    if (targetPage === 0) setRecentSearches((prev) => {
      const next = [trimmed, ...prev.filter((item) => item.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
      saveRecentSearches(next);
      return next;
    });
    setPhase("loading");
    setPage(targetPage);
    setErrorKeyStr("common.error");
    try {
      const lower = trimmed.toLocaleLowerCase();
      let matches: Track[];
      let more: boolean;
      const results = await Promise.allSettled(selectedProviders.map((provider) => {
        const providerQuery = provider === "spotify" ? `${field === "title" ? "track" : "artist"}:${trimmed}` : trimmed;
        return ipc<Track[]>("search_tracks", { provider, query: providerQuery, limit: 30, page: targetPage });
      }));
      const successful = results.filter((result): result is PromiseFulfilledResult<Track[]> => result.status === "fulfilled");
      if (successful.length === 0) throw (results.find((result) => result.status === "rejected") as PromiseRejectedResult)?.reason ?? new Error("Search failed");
      more = successful.some((result) => result.value.length >= 30);
      matches = successful.flatMap((result) => result.value).filter((track) => (field === "title" ? track.title : track.artist).toLocaleLowerCase().includes(lower));
      setTracks(matches);
      setHasMore(more);
      setPhase("ready");
    } catch (error) {
      setErrorKeyStr(errorKey(error));
      setPhase("error");
    }
  };

  const selectedProviderList = providers.filter((item) => selectedProviders.includes(item.id));
  const toggleProvider = (id: Provider) => setSelectedProviders((current) => current.includes(id) ? current.filter((provider) => provider !== id) : [...current, id]);
  const providerLabel = (item: { id: Provider; label: string }) => item.label.startsWith("search.") ? t(item.label) : item.label;

  return <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in">
    <header className="border-b border-white/10 pb-5">
      <h1 className="mb-5 font-syncopate text-xl font-bold uppercase tracking-widest text-text-1">{t("nav.search")}</h1>
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2" role="group" aria-label={t("search.chooseProvider", "Choose a service")}>
        {providers.map((item) => <button key={item.id} type="button" aria-pressed={selectedProviders.includes(item.id)} onClick={() => { toggleProvider(item.id); setTracks([]); setPhase("idle"); setPage(0); }} className={cn("flex h-9 items-center gap-2 border-b-2 px-1 text-xs transition-colors", selectedProviders.includes(item.id) ? "border-accent text-accent" : "border-transparent text-text-3 hover:text-text-1")}>
          <ProviderBadge provider={item.id} className={item.id === "yandex" ? "h-6 w-6" : "h-4 w-4"}/>{providerLabel(item)}
        </button>)}
      </div>
      <div className="mb-3 flex items-center gap-5 text-xs">
        {(["title", "artist"] as const).map((item) => <label key={item} className="flex cursor-pointer items-center gap-2 text-text-3 hover:text-text-1">
          <input type="radio" name="search-field" checked={field === item} onChange={() => { setField(item); setTracks([]); setPhase("idle"); }} className="accent-accent"/>{t(item === "title" ? "search.byTitle" : "search.byArtist", item === "title" ? "Track title" : "Artist")}
        </label>)}
      </div>
      <form className="flex items-center gap-3" onSubmit={(event) => { event.preventDefault(); void run(query); }}>
        <div className="relative min-w-0 flex-1">
          <SearchIcon size={17} className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-text-3"/>
          <input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={selectedProviders.length ? t("search.placeholder") : t("search.chooseProvider", "Choose a service first")} spellCheck={false} className="h-11 w-full border-b border-white/15 bg-transparent pl-7 pr-8 text-sm text-text-1 outline-none placeholder:text-text-3 focus:border-accent"/>
          {query && <button type="button" aria-label={t("common.clear", "Clear")} onClick={() => setQuery("")} className="absolute right-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center text-text-3 hover:text-text-1"><X size={14}/></button>}
        </div>
        <button type="submit" disabled={!selectedProviders.length || !query.trim() || phase === "loading"} className="flex h-10 items-center gap-2 px-2 text-xs font-semibold text-accent transition-colors hover:text-text-1 disabled:cursor-default disabled:opacity-30"><SearchIcon size={15}/><span className="hidden sm:inline">{t("search.submit", "Search")}</span></button>
      </form>
      {selectedProviderList.length > 0 && <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-wider text-text-3">{selectedProviderList.map((item) => <span key={item.id} className="inline-flex items-center gap-1"><ProviderBadge provider={item.id} className="h-3 w-3"/>{providerLabel(item)}</span>)} · {t(field === "title" ? "search.byTitle" : "search.byArtist", field === "title" ? "Track title" : "Artist")}</p>}
    </header>

    {recentSearches.length > 0 && (phase === "idle" || !query.trim()) && <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between"><span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-3"><Clock size={12}/>{t("search.recent", "Recent searches")}</span><button type="button" onClick={() => { setRecentSearches([]); saveRecentSearches([]); }} className="text-[10px] text-text-3 hover:text-accent">{t("search.clearRecent", "Clear")}</button></div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">{recentSearches.map((item) => <button type="button" key={item} onClick={() => { setQuery(item); void run(item); }} className="flex items-center gap-1.5 text-xs text-text-3 hover:text-text-1"><span>{item}</span><X size={11} className="opacity-50 hover:text-accent"/></button>)}</div>
    </section>}

    {phase === "idle" && recentSearches.length === 0 && <EmptyState icon={SearchIcon} title={selectedProviders.length ? t("search.empty") : t("search.chooseProvider", "Choose a service before searching")}/>}
    {phase === "loading" && <CenteredSpinner label={t("search.loading")}/>}
    {phase === "error" && <ErrorNote message={t(errorKeyStr)} onRetry={() => void run(query, page)}/>}
    {phase === "ready" && tracks.length === 0 && <EmptyState icon={SearchIcon} title={t("search.none")}/>}
    {phase === "ready" && tracks.length > 0 && <section className="flex flex-col gap-3"><h2 className="flex items-center gap-2 border-b border-white/[0.06] pb-2 text-[10px] font-semibold uppercase tracking-wider text-text-3">{selectedProviderList.map((item) => <ProviderBadge key={item.id} provider={item.id} className="h-4 w-4"/>)}<span>· {tracks.length}</span></h2><TrackList tracks={tracks}/></section>}

    {phase === "ready" && (tracks.length > 0 || page > 0 || hasMore) && <div className="flex items-center justify-center gap-4 border-t border-white/[0.06] pt-4">
      <button type="button" disabled={page === 0} onClick={() => void run(query, Math.max(0, page - 1))} className="flex items-center gap-1 text-xs text-text-3 transition-colors hover:text-accent disabled:opacity-25"><ChevronLeft size={14}/>{t("common.back", "Previous")}</button>
      <span className="text-xs tabular-nums text-text-3">{t("common.page", "Page")} {page + 1}</span>
      <button type="button" disabled={!hasMore} onClick={() => void run(query, page + 1)} className="flex items-center gap-1 text-xs text-text-3 transition-colors hover:text-accent disabled:opacity-25">{t("common.next", "Next")}<ChevronRight size={14}/></button>
    </div>}
  </div>;
}
