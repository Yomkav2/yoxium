import { homeWidgets } from "./homeWidgets";
import { create } from "zustand";
import { ipc } from "./ipc";
import { useConfig } from "./config";
import type { DeezerUser, HomeFeed, SoundCloudUser, SpotifyUser, VkUser, YandexStatus } from "./types";

/** Yandex account status, kept in sync after login/logout. */
interface YandexState {
  status: YandexStatus | null;
  checked: boolean;
  refresh: () => Promise<void>;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useYandex = create<YandexState>((set) => ({
  status: null,
  checked: false,
  refresh: async () => {
    try {
      const status = await ipc<YandexStatus | null>("yandex_status");
      set({ status, checked: true });
    } catch {
      set({ status: null, checked: true });
    }
  },
  login: async (token) => {
    const status = await ipc<YandexStatus>("yandex_login", { token });
    set({ status, checked: true });
    await useConfig.getState().load();
  },
  logout: async () => {
    await ipc("yandex_logout");
    set({ status: null, checked: true });
    await useConfig.getState().load();
  },
}));

/** SoundCloud account status, kept in sync after connect/logout. */
interface SoundCloudState {
  user: SoundCloudUser | null;
  checked: boolean;
  refresh: () => Promise<void>;
  connect: (input: string) => Promise<void>;
  connectToken: (token: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useSoundCloud = create<SoundCloudState>((set) => ({
  user: null,
  checked: false,
  refresh: async () => {
    try {
      const user = await ipc<SoundCloudUser | null>("soundcloud_status");
      await useConfig.getState().load();
      set({ user, checked: true });
    } catch {
      set({ user: null, checked: true });
    }
  },
  connect: async (input: string) => {
    const user = await ipc<SoundCloudUser>("soundcloud_connect", { input });
    set({ user, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
  connectToken: async (token: string) => {
    const user = await ipc<SoundCloudUser>("soundcloud_connect_token", { token });
    set({ user, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
  logout: async () => {
    await ipc("soundcloud_logout");
    set({ user: null, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
}));

/** Spotify account status, kept in sync after login/logout. */
interface SpotifyState {
  user: SpotifyUser | null;
  checked: boolean;
  refresh: () => Promise<void>;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useSpotify = create<SpotifyState>((set) => ({
  user: null,
  checked: false,
  refresh: async () => {
    try {
      const user = await ipc<SpotifyUser | null>("spotify_status");
      await useConfig.getState().load();
      set({ user, checked: true });
    } catch {
      set({ user: null, checked: true });
    }
  },
  login: async (token: string) => {
    const user = await ipc<SpotifyUser>("spotify_login", { token });
    set({ user, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
  logout: async () => {
    await ipc("spotify_logout");
    set({ user: null, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
}));

/** Deezer account status. */
interface DeezerState {
  user: DeezerUser | null;
  checked: boolean;
  refresh: () => Promise<void>;
  login: (arl: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useDeezer = create<DeezerState>((set) => ({
  user: null,
  checked: false,
  refresh: async () => {
    try {
      const user = await ipc<DeezerUser | null>("deezer_status");
      await useConfig.getState().load();
      set({ user, checked: true });
    } catch {
      set({ user: null, checked: true });
    }
  },
  login: async (arl: string) => {
    const user = await ipc<DeezerUser>("deezer_login", { arl });
    set({ user, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
  logout: async () => {
    await ipc("deezer_logout");
    set({ user: null, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
}));

/** VK Music account status. */
interface VkState {
  user: VkUser | null;
  checked: boolean;
  refresh: () => Promise<void>;
  login: (token: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useVk = create<VkState>((set) => ({
  user: null,
  checked: false,
  refresh: async () => {
    try {
      const user = await ipc<VkUser | null>("vk_status");
      await useConfig.getState().load();
      set({ user, checked: true });
    } catch {
      set({ user: null, checked: true });
    }
  },
  login: async (token: string) => {
    const user = await ipc<VkUser>("vk_login", { token });
    set({ user, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
  logout: async () => {
    await ipc("vk_logout");
    set({ user: null, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
}));

/** YouTube Music connection status. */
interface YtMusicState {
  connected: boolean;
  checked: boolean;
  refresh: () => Promise<void>;
  setCookie: (cookie: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useYtMusic = create<YtMusicState>((set) => ({
  connected: false,
  checked: false,
  refresh: async () => {
    try {
      const connected = await ipc<boolean>("ytmusic_status");
      await useConfig.getState().load();
      set({ connected, checked: true });
    } catch {
      set({ connected: false, checked: true });
    }
  },
  setCookie: async (cookie: string) => {
    await ipc("ytmusic_set_cookie", { cookie });
    set({ connected: true, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
  logout: async () => {
    await ipc("ytmusic_logout");
    set({ connected: false, checked: true });
    await useConfig.getState().load();
    void useLibrary.getState().load(true);
  },
}));

/** Home feed (Yandex playlists + SoundCloud chart), shared by Home/Sidebar. */
interface LibraryState {
  feed: HomeFeed | null;
  state: "idle" | "loading" | "ready" | "error";
  load: (force?: boolean) => Promise<void>;
}

let homeRequest: { key: string; promise: Promise<void> } | null = null;
let loadedHomeKey: string | null = null;
export const useLibrary = create<LibraryState>((set, get) => ({
  feed: null, state: "idle",
  load: async (force = false) => {
    const config = useConfig.getState().config;
    const widgets = homeWidgets(config);
    const key = JSON.stringify([
      config.yandexToken,
      config.soundcloudToken,
      config.soundcloudUser,
      config.spotifyToken,
      config.deezerArl,
      config.vkToken,
      config.ytmusicCookie,
      widgets.map(w => [w.kind, w.kind === "chart" ? w.limit : 0]),
    ]);
    if (homeRequest?.key === key) return homeRequest.promise;
    if (!force && loadedHomeKey === key && get().state === "ready") return;
    const request = { key, promise: Promise.resolve() };
    homeRequest = request;
    if (loadedHomeKey !== key) set({ feed: null, state: "loading" });
    else set({ state: get().feed ? "ready" : "loading" });
    request.promise = ipc<HomeFeed>("home_feed", { widgets }).then(feed => {
      if (homeRequest !== request) return;
      loadedHomeKey = key;
      set({ feed, state: "ready" });
    }).catch(() => { if (homeRequest === request) set({ state: "error" }); })
      .finally(() => { if (homeRequest === request) homeRequest = null; });
    return request.promise;
  },
}));
