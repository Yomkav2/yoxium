import type { AppConfig, BgStyle, RobloxConfig } from "./types";

export interface RobloxAppearance {
  style: BgStyle;
  glassOpacity: number;
  dynamicOpacity: number;
  glassBlur: number;
}

export function robloxAppearance(config: Pick<AppConfig, "bgStyle" | "glassOpacity" | "dynamicOpacity" | "glassBlur">): RobloxAppearance {
  const opacity = (value: number | undefined, fallback: number) => Number.isFinite(value) ? Math.max(0, Math.min(1, value!)) : fallback;
  return {
    style: config.bgStyle === "glass" || config.bgStyle === "dynamic" ? config.bgStyle : "default",
    glassOpacity: opacity(config.glassOpacity, 0.4),
    dynamicOpacity: opacity(config.dynamicOpacity, 0.55),
    glassBlur: Number.isFinite(config.glassBlur) ? Math.max(0, Math.min(40, config.glassBlur!)) : 20,
  };
}

export const DEFAULT_ROBLOX_CONFIG: RobloxConfig = {
  useAccentForText: false,
  islandPosition: "top",
  islandX: 0.5,
  islandY: 0.1,
  lyricsMode: "world",
  lyricsFollowPlayer: true,
  lyricsFaceCamera: true,
  hotkeysEnabled: false,
  visibilityKey: "F6",
  previousKey: "F7",
  toggleKey: "F8",
  nextKey: "F9",
  glassBorderColor: "#ffffff",
  glassBorderTransparency: 0.86,
  islandScale: 1,
  pillWidth: 250,
  pillHeight: 36,
  expandedWidth: 370,
  expandedHeight: 180,
  vinylSpinSpeed: 50,
  lyricsDistance: 8,
  sideOffset: 4.2,
  heightOffset: 0.4,
  letterFadeTime: 1.5,
  letterBounce: 0.6,

  backgroundColor: "#000000",
  textColor: "#ffffff",
  subtextColor: "#9696a5",
  accentColor: "#e12d2d",
  lyricsColor: "#e12d2d",
  lyricsAccentColor: "#e12d2d",
  backgroundTransparency: 0,
  lyricsEnabled: true,
};

export const ROBLOX_SCRIPT = 'loadstring(game:HttpGet("https://yoxi-hub.fun/yoxium/connect/roblox"))()';

export const DEFAULT_MINECRAFT_CONFIG: RobloxConfig = {
  ...DEFAULT_ROBLOX_CONFIG,
  letterFadeTime: 4,
  lyricsAccentColor: "#161616",
};

export const ROBLOX_SLIDERS = [
  { key: "backgroundTransparency", min: 0, max: 0.9, step: 0.01 },
  { key: "glassBorderTransparency", min: 0, max: 1, step: 0.01 },
  { key: "pillWidth", min: 180, max: 500, step: 10 },
  { key: "pillHeight", min: 32, max: 64, step: 2 },
  { key: "expandedWidth", min: 320, max: 600, step: 10 },
  { key: "expandedHeight", min: 180, max: 300, step: 10 },
  { key: "vinylSpinSpeed", min: 0, max: 180, step: 5 },
  { key: "lyricsDistance", min: 2, max: 30, step: 0.5 },
  { key: "sideOffset", min: 0, max: 12, step: 0.1 },
  { key: "heightOffset", min: -5, max: 5, step: 0.1 },
  { key: "letterFadeTime", min: 0.2, max: 4, step: 0.1 },
  { key: "letterBounce", min: 0, max: 1, step: 0.05 },
] as const;

export function effectiveRobloxConfig(settings: RobloxConfig, accent = "#e12d2d"): RobloxConfig {
  return settings.useAccentForText ? { ...settings, textColor: accent, lyricsColor: accent } : settings;
}
