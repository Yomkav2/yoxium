import { useToast } from "./albums";
import i18n from "../i18n";
import { create } from "zustand";
import { ipc } from "./ipc";
import { useConfig } from "./config";
import { useLibrary, useSoundCloud } from "./library";
import type { Track } from "./types";

let likesRequest = 0;
let spotifyLibraryToken: string | null | undefined;
const keyOf = (t: Track) => `${t.provider}:${t.id}`;

interface LikesState {
  /** Yandex track ids liked on the server. */
  yandexIds: string[];
  yandexSet: Set<string>;
  /** SoundCloud tracks liked on the server (requires OAuth token). */
  scTracks: Track[];
  scSet: Set<string>;
  /** True when SoundCloud is connected via OAuth token. */
  scAuthed: boolean;
  /** Spotify tracks liked on the server (requires user token). */
  spTracks: Track[];
  spSet: Set<string>;
  /** True when Spotify is connected via user token. */
  spAuthed: boolean;
  spError: string | null;
  /** Deezer tracks liked on the server. */
  dzTracks: Track[];
  dzSet: Set<string>;
  dzAuthed: boolean;
  /** VK Music tracks liked on the server. */
  vkTracks: Track[];
  vkSet: Set<string>;
  vkAuthed: boolean;
  vkError: string | null;
  /** YouTube Music tracks liked on the server. */
  ytmTracks: Track[];
  ytmSet: Set<string>;
  ytmAuthed: boolean;
  /** Tracks liked locally (no server account). */
  local: Track[];
  localSet: Set<string>;
  loaded: boolean;
  loadedProviders: Set<string>;
  load: () => Promise<void>;
  isLiked: (track: Track) => boolean;
  toggle: (track: Track) => Promise<void>;
}

export const useLikes = create<LikesState>((set, get) => ({
  yandexIds: [],
  yandexSet: new Set(),
  scTracks: [],
  scSet: new Set(),
  scAuthed: false,
  spTracks: [],
  spSet: new Set(),
  spAuthed: false,
  spError: null,
  dzTracks: [],
  dzSet: new Set(),
  dzAuthed: false,
  vkTracks: [],
  vkSet: new Set(),
  vkAuthed: false,
  vkError: null,
  ytmTracks: [],
  ytmSet: new Set(),
  ytmAuthed: false,
  local: [],
  localSet: new Set(),
  loaded: false,
  loadedProviders: new Set(),
  load: async () => {
    const request = ++likesRequest;
    if (!useConfig.getState().loaded) await useConfig.getState().load();
    const token = useConfig.getState().config.spotifyToken;
    const cfg = useConfig.getState().config;
    const savedSpotify = token && token === spotifyLibraryToken ? get().spTracks : [];

    set({ loaded: false, loadedProviders: new Set() });
    const publish = <T,>(provider: string, promise: Promise<T>, apply: (value: T) => void) => promise.then((value) => {
      if (request === likesRequest) {
        apply(value);
        set((state) => ({ loadedProviders: new Set([...state.loadedProviders, provider]) }));
      }
      return value;
    });
    const [yandexIds, scResult, spResult, dzResult, vkResult, ytmResult, local] = await Promise.all([
      publish("yandex", ipc<string[]>("yandex_liked_ids").catch(() => [] as string[]), (ids) => set({ yandexIds: ids, yandexSet: new Set(ids) })),
      publish("soundcloud", ipc<Track[]>("soundcloud_liked_tracks")
        .then((tracks) => ({ tracks, authed: true }))
        .catch(() => ({ tracks: [] as Track[], authed: false })), (result) => set({ scTracks: result.tracks, scSet: new Set(result.tracks.map((track) => track.id)), scAuthed: result.authed })),
      publish("spotify", ipc<Track[]>("spotify_liked_tracks")
        .then((tracks) => ({ tracks, authed: true, error: null as string | null }))
        .catch((error: unknown) => {
          const disconnected = String(error).includes("Spotify not logged in");
          return { tracks: disconnected ? [] : savedSpotify, authed: !disconnected,
            error: disconnected ? null : String(error).includes("spotify_reconnect_required") ? "errors.spotifyReconnect" : "errors.spotifyLikesFailed" };
        }), (result) => set({ spTracks: result.tracks, spSet: new Set(result.tracks.map((track) => track.id)), spAuthed: result.authed, spError: result.error })),
      publish("deezer", cfg.deezerArl
        ? ipc<Track[]>("deezer_liked_tracks")
            .then((tracks) => ({ tracks, authed: true }))
            .catch(() => ({ tracks: [] as Track[], authed: false }))
        : Promise.resolve({ tracks: [] as Track[], authed: false }), (result) => set({ dzTracks: result.tracks, dzSet: new Set(result.tracks.map((track) => track.id)), dzAuthed: result.authed })),
      publish("vk", cfg.vkUserId
        ? ipc<Track[]>("vk_liked_tracks")
            .then((tracks) => ({ tracks, authed: true, error: null as string | null }))
            .catch((error: unknown) => ({ tracks: [] as Track[], authed: false, error: String(error) }))
        : Promise.resolve({ tracks: [] as Track[], authed: false, error: null as string | null }), (result) => set({ vkTracks: result.tracks, vkSet: new Set(result.tracks.map((track) => track.id)), vkAuthed: result.authed, vkError: result.error })),
      publish("ytmusic", cfg.ytmusicCookie
        ? ipc<Track[]>("ytmusic_liked_tracks")
            .then((tracks) => ({ tracks, authed: true }))
            .catch(() => ({ tracks: [] as Track[], authed: false }))
        : Promise.resolve({ tracks: [] as Track[], authed: false }), (result) => set({ ytmTracks: result.tracks, ytmSet: new Set(result.tracks.map((track) => track.id)), ytmAuthed: result.authed })),
      publish("local", ipc<Track[]>("local_liked_list").catch(() => [] as Track[]), (tracks) => set({ local: tracks, localSet: new Set(tracks.map(keyOf)) })),
    ]);
    if (request !== likesRequest) return;
    spotifyLibraryToken = token;
    set({
      yandexIds,
      yandexSet: new Set(yandexIds),
      scTracks: scResult.tracks,
      scSet: new Set(scResult.tracks.map((t) => t.id)),
      scAuthed: scResult.authed,
      spTracks: spResult.tracks,
      spSet: new Set(spResult.tracks.map((t) => t.id)),
      spAuthed: spResult.authed,
      spError: spResult.error,
      dzTracks: dzResult.tracks,
      dzSet: new Set(dzResult.tracks.map((t) => t.id)),
      dzAuthed: dzResult.authed,
      vkTracks: vkResult.tracks,
      vkSet: new Set(vkResult.tracks.map((t) => t.id)),
      vkAuthed: vkResult.authed,
      vkError: vkResult.error,
      ytmTracks: ytmResult.tracks,
      ytmSet: new Set(ytmResult.tracks.map((t) => t.id)),
      ytmAuthed: ytmResult.authed,
      local,
      localSet: new Set(local.map(keyOf)),
      loaded: true,
      loadedProviders: new Set(["yandex", "soundcloud", "spotify", "deezer", "vk", "ytmusic", "local"]),
    });
  },
  isLiked: (track) => {
    const { yandexSet, scSet, scAuthed, spSet, spAuthed, dzSet, dzAuthed, vkSet, vkAuthed, ytmSet, ytmAuthed, localSet } = get();
    if (track.provider === "yandex") return yandexSet.has(track.id);
    if (track.provider === "soundcloud") {
      const isScConnected = scAuthed || Boolean(useSoundCloud.getState().user?.authed);
      if (isScConnected) return scSet.has(track.id);
      return localSet.has(keyOf(track));
    }
    if (track.provider === "spotify" && spAuthed) {
      return spSet.has(track.id);
    }
    if (track.provider === "deezer" && dzAuthed) {
      return dzSet.has(track.id);
    }
    if (track.provider === "vk" && vkAuthed) {
      return vkSet.has(track.id);
    }
    if (track.provider === "ytmusic" && ytmAuthed) {
      return ytmSet.has(track.id);
    }
    return localSet.has(keyOf(track));
  },
  toggle: async (track) => {
    const {
      yandexIds,
      yandexSet,
      scTracks,
      scSet,
      scAuthed,
      spTracks,
      spSet,
      spAuthed,
      dzTracks,
      dzSet,
      dzAuthed,
      vkTracks,
      vkSet,
      vkAuthed,
      ytmTracks,
      ytmSet,
      ytmAuthed,
      localSet,
    } = get();
    if (track.provider === "yandex") {
      const liked = yandexSet.has(track.id);
      const nextIds = liked ? yandexIds.filter((i) => i !== track.id) : [...yandexIds, track.id];
      const nextSet = new Set(nextIds);
      set({ yandexIds: nextIds, yandexSet: nextSet });
      const prevFeed = useLibrary.getState().feed;
      if (prevFeed?.yandex) {
        useLibrary.setState({
          feed: {
            ...prevFeed,
            yandex: {
              ...prevFeed.yandex,
              likedCount: Math.max(0, prevFeed.yandex.likedCount + (liked ? -1 : 1)),
            },
          },
        });
      }
      try {
        await ipc("yandex_set_like", { trackId: track.id, like: !liked });
      } catch {
        // Roll back on failure.
        set({ yandexIds, yandexSet });
        if (prevFeed) {
          useLibrary.setState({ feed: prevFeed });
        }
      }
      return;
    }
    if (track.provider === "soundcloud") {
      const isScConnected = scAuthed || Boolean(useSoundCloud.getState().user?.authed);
      if (isScConnected) {
        const liked = scSet.has(track.id);
        const nextTracks = liked ? scTracks.filter((t) => t.id !== track.id) : [track, ...scTracks];
        const nextSet = new Set(nextTracks.map((t) => t.id));
        set({
          scTracks: nextTracks,
          scSet: nextSet,
        });
        try {
          await ipc("soundcloud_set_like", { trackId: track.id, like: !liked });
        } catch (error) {
          // Roll back on failure and explain why the button reverted.
          set({ scTracks, scSet });
          const message = String(error).includes("soundcloud_like_blocked") || String(error).includes("403")
            ? i18n.t("errors.scLikeBlocked")
            : i18n.t("errors.scLikeFailed");
          useToast.getState().show(message);
        }
        return;
      }
    }
    if (track.provider === "spotify" && spAuthed) {
      const liked = spSet.has(track.id);
      const nextTracks = liked ? spTracks.filter((t) => t.id !== track.id) : [track, ...spTracks];
      const nextSet = new Set(nextTracks.map((t) => t.id));
      set({
        spTracks: nextTracks,
        spSet: nextSet,
      });
      try {
        await ipc("spotify_set_like", { trackId: track.id, like: !liked });
      } catch {
        // Roll back on failure.
        set({ spTracks, spSet });
      }
      return;
    }
    if (track.provider === "vk" && vkAuthed) {
      const liked = vkSet.has(track.id);
      const nextTracks = liked ? vkTracks.filter((t) => t.id !== track.id) : [track, ...vkTracks];
      const nextSet = new Set(nextTracks.map((t) => t.id));
      set({ vkTracks: nextTracks, vkSet: nextSet });
      const ref = (track.streamRef ?? {}) as { audio_id?: string; owner_id?: string };
      if (ref.audio_id && ref.owner_id) {
        try {
          await ipc("vk_set_like", { audioId: ref.audio_id, ownerId: ref.owner_id, like: !liked });
        } catch {
          set({ vkTracks, vkSet });
        }
      }
      return;
    }
    if (track.provider === "deezer" && dzAuthed) {
      const liked = dzSet.has(track.id);
      const nextTracks = liked ? dzTracks.filter((t) => t.id !== track.id) : [track, ...dzTracks];
      set({ dzTracks: nextTracks, dzSet: new Set(nextTracks.map((t) => t.id)) });
      return;
    }
    if (track.provider === "ytmusic" && ytmAuthed) {
      const liked = ytmSet.has(track.id);
      const nextTracks = liked ? ytmTracks.filter((t) => t.id !== track.id) : [track, ...ytmTracks];
      set({ ytmTracks: nextTracks, ytmSet: new Set(nextTracks.map((t) => t.id)) });
      return;
    }
    const liked = localSet.has(keyOf(track));
    if (liked) {
      const next = await ipc<Track[]>("local_liked_remove", {
        provider: track.provider,
        id: track.id,
      });
      set({ local: next, localSet: new Set(next.map(keyOf)) });
    } else {
      const next = await ipc<Track[]>("local_liked_add", { track });
      set({ local: next, localSet: new Set(next.map(keyOf)) });
    }
  },
}));
