import { homeWidgets } from "./homeWidgets";
import { create } from "zustand";
import { inTauri, ipc } from "./ipc";
import { listen } from "@tauri-apps/api/event";
import { DEFAULT_ROBLOX_CONFIG, DEFAULT_MINECRAFT_CONFIG } from "./roblox";
import type { AppConfig } from "./types";

interface ConfigState {
  config: AppConfig;
  loaded: boolean;
  load: () => Promise<void>;
  update: (partial: Partial<AppConfig>) => void;
}

const fallback: AppConfig = {
  minecraft: DEFAULT_MINECRAFT_CONFIG,
  minecraftProfiles: [],
  roblox: DEFAULT_ROBLOX_CONFIG,
  robloxProfiles: [],
  yandexToken: null,
  volume: 0.8,
  muted: false,
  language: "en",
  zenLayout: "cover",
  discordRpcEnabled: true,
  trackView: "list",
  pinVisibility: "sidebar",
  likedDefaultProvider: "auto",
  zenLyricsFontSize: 24,
  likedNavCollapsed: true,
  playlistsNavCollapsed: true,
  soundcloudUser: null,
  soundcloudToken: null,
  customBackground: null,
  backgroundOpacity: 0.35,
  backgroundBlur: 0,
  fadeEnabled: true,
  visualizerEnabled: false,
  visualizerStyle: "bars",
  visualizerPosition: "bottom",
  visualizerSize: 1.0,
  visualizerColor: "accent",
  visualizerNeon: true,
  accentColor: "#e12d2d",
  waveColor: "accent",
  waveCustomColors: ["#e12d2d", "#a855f7"],
  visualizerInZen: false,
  zenBlur: 0,
  waveSkipLiked: false,
  pinGroupByService: false,
  soundcloudChartsEnabled: true,
  soundcloudStreamEnabled: true,
  discordRpcTranslate: false,
  discordRpcLocalCovers: true,
  miniPlayerRepeat: true,
  lastDownloadCommit: null,
  deezerArl: null,
  deezerUser: null,
  vkUserId: null,
  vkUser: null,
  ytmusicCookie: null,
  closeToTray: true,
  waveAutoplay: true,
  trackNotifications: false,
  yoxiumToken: null,
  yoxiumUser: null,
  equalizerEnabled: false,
  equalizerPreset: "flat",
  equalizerBands: [0, 0, 0, 0, 0],
  equalizerChannelMode: "both",
  spatialAudioEnabled: false,
  spatialAudioWidth: 0.7,
  spatialAudioBass: 0.6,
  bgStyle: "default",
  appTheme: "obsidian",
  customAppTheme: {
    bg: "#070709",
    surfaces: ["#101014", "#19191f", "#24242c", "#30303a"],
    line: "#373740",
    accent: "#ff252f",
  },
  glassOpacity: 0.4,
  glassBlur: 20,
  glassBlurScene: false,
  dynamicBlur: 40,
  dynamicOpacity: 0.55,
  weatherEffect: "none",
  weatherIntensity: 1.0,
  sidebarPosition: "left",
  sidebarCollapsed: false,
  animationPreset: "smooth",
  customAnimationDuration: 240,
  customAnimationEasing: "smooth",
  customFontFamily: null,
  customFontSource: "default",
  customFontUrl: null,
  fontSizeScale: 1.0,
  downloadDir: null,
  yandexDirect: false,
  proxyUrl: null,
};

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let positionListenerStarted = false;

export const useConfig = create<ConfigState>((set, get) => ({
  config: fallback,
  loaded: false,
  load: async () => {
    if (inTauri && !positionListenerStarted) {
      positionListenerStarted = true;
      await listen<{ islandX: number; islandY: number }>("roblox_position_changed", ({ payload }) => {
        set((state) => ({ config: { ...state.config, roblox: { ...DEFAULT_ROBLOX_CONFIG, ...state.config.roblox, islandPosition: "custom", ...payload } } }));
      }).catch(() => { positionListenerStarted = false; });
    }
    try {
      const config = await ipc<AppConfig>("get_config");
      set({ config: { ...fallback, ...config, homeWidgets: homeWidgets(config) }, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  update: (partial) => {
    const config = { ...get().config, ...partial };
    set({ config });
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void ipc("save_config", { config: get().config }).catch(() => {});
    }, 300);
  },
}));
