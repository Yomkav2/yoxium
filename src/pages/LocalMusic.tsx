import { ArrowUpDown, FolderSearch, HardDrive, Plus, Search as SearchIcon, Trash2, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { inTauri, ipc } from "../lib/ipc";
import type { Track } from "../lib/types";
import { useTranslation } from "react-i18next";
import { useToast } from "../lib/albums";
import { TrackCollection } from "../components/TrackCollection";
import { useLocalMusic } from "../lib/localMusic";
import { usePlayer } from "../lib/player";
import { CenteredSpinner } from "../components/Spinner";
import { cn } from "../lib/format";

export function LocalMusicPage() {
  const { t } = useTranslation();
  const tracks = useLocalMusic((s) => s.tracks);
  const loadTracks = useLocalMusic((s) => s.load);
  useEffect(() => { void loadTracks(); }, [loadTracks]);
  useEffect(() => { void useLocalMusic.getState().refreshDurations(); }, []);
  const loading = useLocalMusic((s) => s.loading);
  const scanMusicFolder = useLocalMusic((s) => s.scanMusicFolder);
  const importFiles = useLocalMusic((s) => s.importFiles);
  const clearAll = useLocalMusic((s) => s.clearAll);
  const playQueue = usePlayer((s) => s.playQueue);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<"default" | "name" | "artist" | "duration">("default");
  const [sortAsc, setSortAsc] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);
  useEffect(() => {
    if (!inTauri) return;
    let cancelled = false;
    const listener = getCurrentWebview().onDragDropEvent(event => {
      if (cancelled || document.querySelector('[data-album-cover]') || event.payload.type !== 'drop') return;
      void ipc<Track[]>('scan_local_audio_files', { paths: event.payload.paths })
        .then(tracks => { if (!cancelled) useLocalMusic.getState().addTracks(tracks); })
        .catch(() => useToast.getState().show(t('local.importFailed')));
    });
    return () => { cancelled = true; void listener.then(unlisten => unlisten()); };
  }, [t]);

  const processedTracks = useMemo(() => {
    let list = tracks;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter((tr) => tr.title.toLowerCase().includes(q) || tr.artist.toLowerCase().includes(q));
    }
    if (sortField !== "default") {
      list = [...list].sort((a, b) => {
        let diff = 0;
        if (sortField === "name") diff = a.title.localeCompare(b.title);
        else if (sortField === "artist") diff = a.artist.localeCompare(b.artist);
        else if (sortField === "duration") diff = a.durationMs - b.durationMs;
        return sortAsc ? diff : -diff;
      });
    }
    return list;
  }, [tracks, search, sortField, sortAsc]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void importFiles(e.target.files).catch(() => useToast.getState().show(t("local.importFailed")));
      e.target.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void importFiles(e.dataTransfer.files).catch(() => useToast.getState().show(t("local.importFailed")));
    }
  };

  return (
    <div
      className="flex flex-col gap-6 p-4 sm:p-6 pb-20 fade-in min-h-full"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        accept="audio/*,video/mp4,.mp3,.flac,.wav,.ogg,.m4a,.aac,.mp4"
        className="hidden"
      />

      {/* Header */}
      <header className="flex flex-col sm:flex-row items-center sm:items-end text-center sm:text-left gap-4 sm:gap-5">
        <div className="grid h-28 w-28 sm:h-36 sm:w-36 shrink-0 place-items-center rounded-2xl glass-surface bg-surface-1 border border-white/10 shadow-[0_16px_40px_rgba(0,0,0,0.8)]">
          <HardDrive size={52} className="text-white sm:w-[60px] sm:h-[60px]" strokeWidth={1.8} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-3">
            Offline Library
          </span>
          <h1 className="font-syncopate uppercase text-2xl md:text-3xl font-extrabold tracking-wider text-text-1">
            LOCAL FILES
          </h1>
          <p className="text-sm text-text-2">
            {tracks.length} {t("home.tracks", "tracks")} · {t("local.subtitle", "Play local audio files without connecting streaming services")}
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 h-9 rounded-xl px-4 text-xs font-semibold bg-text-1 text-black raised transition-transform hover:scale-[1.03] active:scale-95"
            >
              <Plus size={16} strokeWidth={2.2} />
              <span>{t("local.addFiles", "Add Audio Files")}</span>
            </button>

            <button
              type="button"
              onClick={() => void scanMusicFolder()}
              className="flex items-center gap-2 h-9 rounded-xl px-4 text-xs font-semibold bg-surface-2 text-text-1 border border-white/10 hover:bg-surface-3 transition-colors"
            >
              <FolderSearch size={16} strokeWidth={1.9} />
              <span>{t("local.scanFolder", "Scan Music Folder")}</span>
            </button>

            {tracks.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                title="Clear local list"
                className="grid h-9 w-9 place-items-center rounded-xl bg-surface-2 text-text-3 hover:text-accent hover:bg-surface-3 transition-colors border border-white/10"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>
      </header>

      {inTauri && tracks.some(track => String((track.streamRef as {localPath?:string})?.localPath ?? "").startsWith("blob:")) && <p className="rounded-xl border border-white/10 bg-surface-1 p-4 text-sm text-text-2">{t('local.reimportLegacy')}</p>}
      {/* Drag & Drop Overlay or Notification */}
      {isDragOver && (
        <div className="flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-dashed border-accent bg-accent/10 text-center animate-in fade-in duration-150">
          <Upload size={32} className="text-accent mb-2 animate-bounce" />
          <p className="text-sm font-semibold text-white">Drop audio files here to import</p>
        </div>
      )}

      {loading && <CenteredSpinner label="Scanning files..." />}

      {/* Filter and Track list */}
      {!loading && tracks.length > 0 && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search local tracks..."
                className="h-9 w-full rounded-xl bg-surface-2 pl-9 pr-8 text-xs text-text-1 border border-white/10 outline-none focus:border-white/25 placeholder:text-text-3"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-3 hover:text-white"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {tracks.length > 5 && (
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

          <TrackCollection
            tracks={processedTracks}
            onPlay={(idx) => playQueue(processedTracks, idx, "Local Files")}
          />
        </div>
      )}

      {!loading && tracks.length === 0 && !isDragOver && (
        <div className="flex flex-col items-center justify-center py-20 text-center text-text-3 border border-dashed border-white/10 rounded-2xl glass-surface bg-surface-1/40">
          <HardDrive size={48} className="mb-3 opacity-30 text-white" />
          <p className="text-base font-semibold text-text-2 mb-1">No local tracks imported yet</p>
          <p className="text-xs max-w-sm text-text-3 mb-4">
            Click "Add Audio Files", scan your system Music folder, or drag and drop MP3, WAV, FLAC, M4A files directly into the window.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 h-9 rounded-xl px-4 text-xs font-semibold bg-surface-2 text-text-1 border border-white/10 hover:bg-surface-3 transition-colors"
          >
            <Plus size={15} />
            <span>Select Files</span>
          </button>
        </div>
      )}
    </div>
  );
}
