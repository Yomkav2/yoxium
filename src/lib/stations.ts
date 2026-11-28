import { create } from "zustand";
import { useConfig } from "./config";
import { ipc } from "./ipc";
import type { PlaylistMeta } from "./types";

export interface WaveStation { seed: string; title: string; category: "genre" | "mood" | "activity" }
export interface StationGroup { id: string; title: string; playlists: PlaylistMeta[] }
let request: { language: string; token: string | null; promise: Promise<void> } | null = null;
let loaded: { language: string; token: string | null } | null = null;
export const useStations = create<{ stations: WaveStation[]; error: boolean; load: (language: string, force?: boolean) => Promise<void> }>((set) => ({
  stations: [], error: false,
  load: async (language, force = false) => {
    const token = useConfig.getState().config.yandexToken;
    if (request?.language === language && request.token === token) return request.promise;
    if (!force && loaded?.language === language && loaded.token === token) return;
    const next = { language, token, promise: Promise.resolve() };
    request = next;
    loaded = null;
    set({ stations: [], error: false });
    next.promise = ipc<WaveStation[]>("yandex_stations", { language }).then((stations) => {
      if (request !== next || useConfig.getState().config.yandexToken !== token) return;
      if (!stations.length) throw new Error("empty_station_catalog");
      loaded = { language, token };
      set({ stations, error: false });
    }).catch(() => {
      if (request === next && useConfig.getState().config.yandexToken === token) set({ error: true });
    }).finally(() => { if (request === next) request = null; });
    return next.promise;
  },
}));
export const HOME_SECTIONS = ["wave", "library", "playlists", "chart", "stream"] as const;
