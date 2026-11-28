import { create } from "zustand";
import { inTauri, ipc } from "./ipc";
import type { Track } from "./types";
import { localMetadata, saveLocalMetadata } from "./localTrackMetadata";

const LOCAL_STORAGE_KEY = "yoxium_local_tracks";
let refreshingDurations = false;
function localPath(track: Track): string | undefined {
  const path = (track.streamRef as { localPath?: string })?.localPath;
  return path && !path.startsWith("blob:") ? path : undefined;
}
function browserDuration(src: string): Promise<number> {
  return new Promise(resolve => {
    const audio = new Audio();
    const finish = () => {
      clearTimeout(timer);
      const ms = Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : 0;
      audio.onloadedmetadata = null; audio.onerror = null;
      audio.removeAttribute("src"); audio.load();
      resolve(ms);
    };
    const timer = setTimeout(finish, 5000);
    audio.preload = "metadata";
    audio.onloadedmetadata = finish; audio.onerror = finish;
    audio.src = src;
  });
}

interface LocalMusicState {
  tracks: Track[];
  loading: boolean;
  load: () => Promise<void>;
  refreshDurations: () => Promise<void>;
  addTracks: (newTracks: Track[]) => void;
  removeTrack: (id: string) => void;
  clearAll: () => void;
  scanMusicFolder: () => Promise<number>;
  importFiles: (files: FileList | File[]) => Promise<number>;
}

function loadSavedTracks(): Track[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(localMetadata);
    }
  } catch {}
  return [];
}

function saveTracks(tracks: Track[]) {
  // Metadata edits have their own atomic document. Keep original library records
  // so an edited cover is not stored a second time on each subsequent import.
  let original: Track[] = [];
  try { const saved = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "[]"); if (Array.isArray(saved)) original = saved; } catch { /* First import. */ }
  const byId = new Map(original.map(track => [track.id, track]));
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(tracks.map(track => byId.get(track.id) ?? track)));
}

export const useLocalMusic = create<LocalMusicState>((set, get) => ({
  tracks: loadSavedTracks(),
  loading: false,

  load: async () => {
    const saved = loadSavedTracks();
    set({ tracks: saved });
    if (!inTauri) return;
    try {
      const persisted = await ipc<Track[]>("local_library_load");
      if (persisted.length) {
        saveTracks(persisted);
        set({ tracks: persisted.map(localMetadata) });
      } else if (saved.length) {
        await ipc("local_library_save", { tracks: saved });
      }
    } catch {
      // Keep the browser storage copy if native persistence is unavailable.
    }
  },

  refreshDurations: async () => {
    if (!inTauri || refreshingDurations) return;
    refreshingDurations = true;
    try {
      const missing = get().tracks.filter(track => !track.durationMs && localPath(track));
      for (let i = 0; i < missing.length; i += 50) {
        const batch = missing.slice(i, i + 50);
        const durations = await ipc<Record<string, number>>("local_audio_durations", { paths: batch.map(localPath) });
        for (const track of batch) {
          const durationMs = durations[localPath(track)!];
          if (durationMs > 0) saveLocalMetadata(track, { durationMs });
        }
        set({ tracks: get().tracks.map(localMetadata) });
      }
    } catch { /* Missing files stay available for reimport; retry next visit. */ }
    finally { refreshingDurations = false; }
  },

  addTracks: (newTracks) => {
    const existing = get().tracks;
    const existingIds = new Set(existing.map((t) => t.id));
    const toAdd = newTracks.filter((t) => !existingIds.has(t.id));
    if (toAdd.length === 0) return;
    const merged = [...existing, ...toAdd];
    saveTracks(merged);
    if (inTauri) void ipc("local_library_save", { tracks: merged }).catch(() => {});
    set({ tracks: merged });
  },

  removeTrack: (id) => {
    const next = get().tracks.filter((t) => t.id !== id);
    saveTracks(next);
    if (inTauri) void ipc("local_library_save", { tracks: next }).catch(() => {});
    set({ tracks: next });
  },

  clearAll: () => {
    saveTracks([]);
    if (inTauri) void ipc("local_library_save", { tracks: [] }).catch(() => {});
    set({ tracks: [] });
  },

  scanMusicFolder: async () => {
    set({ loading: true });
    try {
      const defaultDir = await ipc<string | null>("get_default_music_dir").catch(() => null);
      if (!defaultDir) {
        set({ loading: false });
        return 0;
      }
      const scanned = await ipc<Track[]>("scan_local_audio_files", { paths: [defaultDir] });
      if (scanned && scanned.length > 0) {
        get().addTracks(scanned);
        set({ loading: false });
        return scanned.length;
      }
    } catch {}
    set({ loading: false });
    return 0;
  },

  importFiles: async (files) => {
    set({ loading: true });
    const imported: Track[] = [];

    try { for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (!["mp3", "flac", "wav", "ogg", "m4a", "aac", "mp4"].includes(ext || "")) {
        continue;
      }
      if (inTauri) {
        if (file.size > 256 * 1024 * 1024) throw new Error("local_file_too_large");
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        imported.push(await ipc<Track>("import_local_audio", { name: file.name, data }));
        continue;
      }

      // Check if file has path property (Electron/Tauri)
      const filePath = (file as unknown as { path?: string }).path;
      const fileStem = file.name.replace(/\.[^/.]+$/, "");
      const [artist, title] = fileStem.includes(" - ")
        ? fileStem.split(" - ").map((s) => s.trim())
        : ["Local Music", fileStem];

      let streamUrl = "";
      if (filePath) {
        // Direct local streaming via Tauri media server
        streamUrl = filePath;
      } else {
        // Web blob URL fallback
        streamUrl = URL.createObjectURL(file);
      }

      const id = `local_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;
      imported.push({
        id,
        provider: "local",
        title: title || fileStem,
        artist: artist || "Local Music",
        durationMs: await browserDuration(streamUrl),
        cover: null,
        streamRef: { localPath: streamUrl },
        liked: false,
        artists: [{ name: artist || "Local Music" }],
      });
    } } finally {
      try { if (imported.length) get().addTracks(imported); }
      finally { set({ loading: false }); }
    }

    return imported.length;
  },
}));
