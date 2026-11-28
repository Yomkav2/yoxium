import { create } from "zustand";
import { ipc } from "./ipc";
import type { PlaylistMeta, Track } from "./types";

interface PinnedState {
  tracks: Track[];
  playlists: PlaylistMeta[];
  loaded: boolean;
  load: () => Promise<void>;
  toggle: (track: Track) => Promise<void>;
  reorderTracks: (tracks: Track[]) => Promise<void>;
  togglePlaylist: (playlist: PlaylistMeta) => Promise<void>;
  reorderPlaylists: (playlists: PlaylistMeta[]) => Promise<void>;
  isPinned: (track: Track) => boolean;
  isPlaylistPinned: (playlist: PlaylistMeta) => boolean;
}

export const usePinned = create<PinnedState>((set, get) => ({
  tracks: [],
  playlists: [],
  loaded: false,
  load: async () => {
    try {
      const [tracks, playlists] = await Promise.all([
        ipc<Track[]>("pinned_list").catch(() => []),
        ipc<PlaylistMeta[]>("pinned_playlists_list").catch(() => []),
      ]);
      set({ tracks, playlists, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  toggle: async (track) => {
    try {
      const tracks = await ipc<Track[]>("pinned_toggle", { track });
      set({ tracks });
    } catch {}
  },
  reorderTracks: async (tracks) => {
    set({ tracks });
    try {
      await ipc("pinned_reorder", { tracks });
    } catch {}
  },
  togglePlaylist: async (playlist) => {
    try {
      const playlists = await ipc<PlaylistMeta[]>("pinned_playlists_toggle", { playlist });
      set({ playlists });
    } catch {}
  },
  reorderPlaylists: async (playlists) => {
    set({ playlists });
    try {
      await ipc("pinned_playlists_reorder", { playlists });
    } catch {}
  },
  isPinned: (track) =>
    get().tracks.some((t) => t.provider === track.provider && t.id === track.id),
  isPlaylistPinned: (playlist) =>
    get().playlists.some((p) => p.provider === playlist.provider && p.id === playlist.id),
}));
