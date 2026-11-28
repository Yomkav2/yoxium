import { ChevronLeft, ChevronRight, Clock, Search as SearchIcon, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorKey, ipc } from "../lib/ipc";
import { useConfig } from "../lib/config";
import { useYandex } from "../lib/library";
import { useLocalMusic } from "../lib/localMusic";
import type { Track } from "../lib/types";
import { EmptyState, ErrorNote } from "../components/EmptyState";
import { CenteredSpinner } from "../components/Spinner";
import { TrackList } from "../components/TrackList";
import { cn } from "../lib/format";

type Phase = "idle" | "loading" | "ready" | "error";

interface SearchOutcome {
  soundcloud: Track[];
  yandex: Track[];
  spotify: Track[];
  deezer: Track[];
  ytmusic: Track[];
  vk: Track[];
  local: Track[];
}

const RECENT_SEARCHES_KEY = "yoxium_recent_searches";

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveRecentSearches(list: string[]) {
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
  } catch {}
}

export function Search() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorKeyStr, setErrorKeyStr] = useState("common.error");
  const [sourceFilter, setSourceFilter] = useState<"all" | "yandex" | "soundcloud" | "spotify" | "deezer" | "ytmusic" | "vk" | "local">("all");
  const [page, setPage] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const yandex = useYandex((s) => s.status);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const run = async (q: string, targetPage = 0) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (targetPage === 0) {
      setRecentSearches((prev) => {
        const next = [trimmed, ...prev.filter((item) => item.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
        saveRecentSearches(next);
        return next;
      });
    }
    setPhase("loading");
    setPage(targetPage);
    setErrorKeyStr("common.error");
    try {
      const localAll = useLocalMusic.getState().tracks;
      const lower = trimmed.toLowerCase();
      const localMatches = localAll
        .filter((tr) => tr.title.toLowerCase().includes(lower) || tr.artist.toLowerCase().includes(lower))
        .slice(targetPage * 30, (targetPage + 1) * 30);

      const [sc, ya, sp, dz, ytm, vk] = await Promise.all([
        ipc<Track[]>("search_tracks", {
          provider: "soundcloud",
          query: trimmed,
          limit: 30,
          page: targetPage,
        }).catch(() => [] as Track[]),
        yandex
          ? ipc<Track[]>("search_tracks", {
              provider: "yandex",
              query: trimmed,
              limit: 30,
              page: targetPage,
            }).catch(() => [] as Track[])
          : Promise.resolve([] as Track[]),
        ipc<Track[]>("search_tracks", {
          provider: "spotify",
          query: trimmed,
          limit: 30,
          page: targetPage,
        }).catch(() => [] as Track[]),
        ipc<Track[]>("search_tracks", {
          provider: "deezer",
          query: trimmed,
          limit: 30,
          page: targetPage,
        }).catch(() => [] as Track[]),
        ipc<Track[]>("search_tracks", {
          provider: "ytmusic",
          query: trimmed,
          limit: 30,
          page: targetPage,
        }).catch(() => [] as Track[]),
        useConfig.getState().config.vkToken
          ? ipc<Track[]>("search_tracks", {
              provider: "vk",
              query: trimmed,
              limit: 30,
              page: targetPage,
            }).catch(() => [] as Track[])
          : Promise.resolve([] as Track[]),
      ]);
      setOutcome({ soundcloud: sc, yandex: ya, spotify: sp, deezer: dz, ytmusic: ytm, vk, local: localMatches });
      setPhase("ready");
    } catch (err) {
      setErrorKeyStr(errorKey(err));
      setPhase("error");
    }
  };

  const sections: { key: string; label: string; tracks: Track[] }[] = outcome
    ? [
        { key: "soundcloud", label: t("search.soundcloud"), tracks: outcome.soundcloud },
        { key: "yandex", label: t("search.yandex"), tracks: outcome.yandex },
        { key: "spotify", label: "Spotify", tracks: outcome.spotify },
        { key: "deezer", label: "Deezer", tracks: outcome.deezer },
        { key: "ytmusic", label: "YouTube Music", tracks: outcome.ytmusic },
        { key: "vk", label: "VK Музыка", tracks: outcome.vk },
        { key: "local", label: "Local Files", tracks: outcome.local },
      ]
        .filter((s) => s.tracks.length > 0)
        .filter((s) => sourceFilter === "all" || s.key === sourceFilter)
    : [];
  const total = sections.reduce((acc, s) => acc + s.tracks.length, 0);

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in">
      <div className="relative">
        <SearchIcon
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-3"
        />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void run(query, 0);
          }}
          placeholder={t("search.placeholder")}
          spellCheck={false}
          className={cn(
            "h-11 w-full rounded-xl bg-surface-2 pl-11 pr-4 text-sm text-text-1 outline-none raised",
            "placeholder:text-text-3 focus:ring-1 focus:ring-white/15",
          )}
        />
      </div>

      {outcome && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", t("common.all") || "All"],
              ["yandex", t("search.yandex")],
              ["soundcloud", t("search.soundcloud")],
              ["spotify", "Spotify"],
              ["deezer", "Deezer"],
              ["ytmusic", "YouTube Music"],
              ["vk", "VK Музыка"],
              ["local", "Local Files"],
            ] as const
          ).map(([f, label]) => (
            <button
              key={f}
              onClick={() => setSourceFilter(f)}
              className={cn(
                "h-8 rounded-lg px-3.5 text-xs font-semibold raised transition-colors",
                sourceFilter === f
                  ? "bg-text-1 text-black font-bold"
                  : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {recentSearches.length > 0 && (phase === "idle" || !query.trim()) && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-3 flex items-center gap-1.5">
              <Clock size={12} />
              {t("search.recent", "Recent searches")}
            </span>
            <button
              type="button"
              onClick={() => {
                setRecentSearches([]);
                saveRecentSearches([]);
              }}
              className="text-[11px] text-text-3 hover:text-white transition-colors"
            >
              {t("search.clearRecent", "Clear")}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {recentSearches.map((item) => (
              <div
                key={item}
                className="group flex items-center gap-1.5 h-8 rounded-lg pl-3 pr-2 bg-surface-2 hover:bg-surface-3 text-text-2 hover:text-text-1 text-xs font-medium raised border border-white/5 transition-colors cursor-pointer"
                onClick={() => {
                  setQuery(item);
                  void run(item, 0);
                }}
              >
                <span>{item}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = recentSearches.filter((x) => x !== item);
                    setRecentSearches(next);
                    saveRecentSearches(next);
                  }}
                  className="grid h-4 w-4 place-items-center rounded text-text-3 hover:text-white"
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {phase === "idle" && recentSearches.length === 0 && (
        <EmptyState icon={SearchIcon} title={t("search.empty")} />
      )}
      {phase === "loading" && <CenteredSpinner label={t("search.loading")} />}
      {phase === "error" && (
        <ErrorNote message={t(errorKeyStr)} onRetry={() => void run(query)} />
      )}
      {phase === "ready" && total === 0 && <EmptyState icon={SearchIcon} title={t("search.none")} />}
      {phase === "ready" &&
        sections.map((section) => (
          <section key={section.key} className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-3">
              {section.label}
              <span className="text-text-3/60">· {section.tracks.length}</span>
            </h2>
            <TrackList tracks={section.tracks} />
          </section>
        ))}

      {/* Pagination Controls */}
      {phase === "ready" && total > 0 && (
        <div className="flex items-center justify-center gap-3 pt-4 border-t border-white/5">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => void run(query, Math.max(0, page - 1))}
            className="flex items-center gap-1.5 rounded-lg bg-surface-2 px-3.5 py-1.5 text-xs font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1 disabled:opacity-30 disabled:cursor-default"
          >
            <ChevronLeft size={14} />
            <span>{t("common.back", "Previous")}</span>
          </button>

          <span className="text-xs font-semibold tabular-nums text-text-2 px-2">
            {t("common.page", "Page")} {page + 1}
          </span>

          <button
            type="button"
            disabled={total < 10}
            onClick={() => void run(query, page + 1)}
            className="flex items-center gap-1.5 rounded-lg bg-surface-2 px-3.5 py-1.5 text-xs font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1 disabled:opacity-30 disabled:cursor-default"
          >
            <span>{t("common.next", "Next")}</span>
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
