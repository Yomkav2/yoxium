import type React from "react";
import type { CustomAppTheme } from "./types";

export const DEFAULT_ACCENT = "#ff252f";
export const DEFAULT_WAVE_CUSTOM_COLORS: [string, string] = ["#ff252f", "#ff252f"];
export const DEFAULT_CUSTOM_APP_THEME: CustomAppTheme = {
  bg: "#070709",
  surfaces: ["#101014", "#19191f", "#24242c", "#30303a"],
  line: "#373740",
  accent: "#ff252f",
};

export const APP_THEMES = [
  { id: "obsidian", name: "Обсидиан", nameEn: "Obsidian", bg: "#000000", surfaces: ["#0a0a0a", "#141414", "#1d1d1d", "#242424"], line: "#252525", accent: "#ff252f" },
  { id: "aurora", name: "Аврора", nameEn: "Aurora", bg: "#061014", surfaces: ["#0a181e", "#10242b", "#1b323a", "#24414b"], line: "#29414a", accent: "#38bdf8" },
  { id: "sunset", name: "Закат", nameEn: "Sunset", bg: "#100906", surfaces: ["#1a100b", "#26160e", "#342016", "#41291a"], line: "#493024", accent: "#fb923c" },
  { id: "emerald", name: "Изумрудный лес", nameEn: "Emerald Forest", bg: "#04110d", surfaces: ["#091a14", "#0e241b", "#173126", "#1e3d30"], line: "#254335", accent: "#34d399" },
  { id: "amethyst", name: "Аметист", nameEn: "Amethyst", bg: "#0b0810", surfaces: ["#130d1c", "#1c1428", "#281c38", "#342548"], line: "#3b2b50", accent: "#a78bfa" },
  { id: "night-rose", name: "Ночная роза", nameEn: "Night Rose", bg: "#10080b", surfaces: ["#1c0d13", "#28131b", "#371b25", "#47222f"], line: "#4e2935", accent: "#fb7185" },
  { id: "monolith", name: "Монолит", nameEn: "Monolith", bg: "#08090b", surfaces: ["#111317", "#191c21", "#22262c", "#2d323a"], line: "#343941", accent: "#a3a3a3" },
  { id: "deep-red", name: "Багровый", nameEn: "Deep Red", bg: "#100506", surfaces: ["#1a090a", "#260f11", "#351619", "#451f22"], line: "#51272b", accent: "#fb3944" },
  { id: "slate", name: "Сланец", nameEn: "Slate", bg: "#080b10", surfaces: ["#111720", "#19222e", "#222e3d", "#2c3a4b"], line: "#354558", accent: "#8ab4f8" },
  { id: "cobalt", name: "Кобальт", nameEn: "Cobalt", bg: "#070b17", surfaces: ["#0e1426", "#151e35", "#1d2b49", "#26395c"], line: "#30456d", accent: "#7aa2ff" },
  { id: "plum", name: "Слива", nameEn: "Plum", bg: "#100914", surfaces: ["#1a1021", "#26172f", "#35213f", "#452c51"], line: "#52365e", accent: "#d08cff" },
  { id: "moss", name: "Мох", nameEn: "Moss", bg: "#0b1008", surfaces: ["#141b10", "#1d2817", "#293620", "#35452a"], line: "#405334", accent: "#a3c96b" },
  { id: "copper", name: "Медь", nameEn: "Copper", bg: "#110b08", surfaces: ["#1b120d", "#291b13", "#38261b", "#493324"], line: "#59402f", accent: "#d99a63" },
  { id: "deep-teal", name: "Бирюзовая ночь", nameEn: "Deep Teal", bg: "#06100f", surfaces: ["#0c1918", "#122524", "#1a3331", "#23413e"], line: "#2c504c", accent: "#47c7b5" },
] as const;

export function applyAppTheme(id?: string | null, custom?: CustomAppTheme | null): void {
  if (typeof document === "undefined") return;
  const theme = id === "custom"
    ? { id: "custom", ...(custom ?? DEFAULT_CUSTOM_APP_THEME) }
    : APP_THEMES.find((item) => item.id === id) ?? APP_THEMES[0];
  const surfaces = "surfaces" in theme && Array.isArray(theme.surfaces) ? theme.surfaces : DEFAULT_CUSTOM_APP_THEME.surfaces;
  const root = document.documentElement;
  root.dataset.appTheme = theme.id;
  root.style.setProperty("--base-app-bg", theme.bg);
  root.style.setProperty("--base-theme-surface-1", surfaces[0]);
  root.style.setProperty("--base-theme-surface-2", surfaces[1]);
  root.style.setProperty("--base-theme-surface-3", surfaces[2]);
  root.style.setProperty("--base-theme-elevated", surfaces[3]);
  root.style.setProperty("--base-theme-line", theme.line);
  root.style.setProperty("--color-bg", theme.bg);
  root.style.setProperty("--theme-surface-1", surfaces[0]);
  root.style.setProperty("--theme-surface-2", surfaces[1]);
  root.style.setProperty("--theme-surface-3", surfaces[2]);
  root.style.setProperty("--theme-elevated", surfaces[3]);
  root.style.setProperty("--color-surface-1", surfaces[0]);
  root.style.setProperty("--color-surface-2", surfaces[1]);
  root.style.setProperty("--color-surface-3", surfaces[2]);
  root.style.setProperty("--color-elevated", surfaces[3]);
  root.style.setProperty("--color-line", theme.line);
}

export interface AccentPreset {
  id: string;
  color: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: "crimson", color: "#ff252f" },
  { id: "violet", color: "#a855f7" },
  { id: "sky", color: "#0ea5e9" },
  { id: "emerald", color: "#10b981" },
  { id: "amber", color: "#f59e0b" },
  { id: "rose", color: "#f43f5e" },
];

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return isNaN(r) || isNaN(g) || isNaN(b) ? null : { r, g, b };
  }
  return null;
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(225, 45, 45, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export function lightenHex(hex: string, amount = 0.2): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.min(255, Math.round(rgb.r + (255 - rgb.r) * amount));
  const g = Math.min(255, Math.round(rgb.g + (255 - rgb.g) * amount));
  const b = Math.min(255, Math.round(rgb.b + (255 - rgb.b) * amount));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export function interpolateHex(hex1: string, hex2: string, t: number): string {
  const rgb1 = hexToRgb(hex1) ?? { r: 225, g: 45, b: 45 };
  const rgb2 = hexToRgb(hex2) ?? { r: 168, g: 85, b: 247 };
  const clampedT = Math.max(0, Math.min(1, t));
  const r = Math.round(rgb1.r + (rgb2.r - rgb1.r) * clampedT);
  const g = Math.round(rgb1.g + (rgb2.g - rgb1.g) * clampedT);
  const b = Math.round(rgb1.b + (rgb2.b - rgb1.b) * clampedT);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

/** Applies the accent color variables to document.documentElement.style */
export function applyAccentColor(hex?: string | null): void {
  if (typeof document === "undefined") return;
  const target = hex && hexToRgb(hex) ? hex : DEFAULT_ACCENT;
  const strong = lightenHex(target, 0.22);
  const glow = hexToRgba(target, 0.4);
  const subtle = hexToRgba(target, 0.1);

  document.documentElement.style.setProperty("--color-accent", target);
  document.documentElement.style.setProperty("--color-accent-strong", strong);
  document.documentElement.style.setProperty("--color-accent-glow", glow);
  document.documentElement.style.setProperty("--color-accent-subtle", subtle);
}

export interface WavePalette {
  id: string;
  mesh: string[];
  orb1Style: React.CSSProperties;
  orb2Style: React.CSSProperties;
  previewGradient: string;
  titleGradient: string;
  titleGlow: string;
  backdropGlow: string;
  accentText: string;
}

const PRESET_WAVE_PALETTES: Record<
  string,
  {
    mesh: string[];
    orb1: string;
    orb2: string;
    swatchMesh: string[];
    titleGradient: string;
    titleGlow: string;
    backdropGlow: string;
    accentText: string;
  }
> = {
  accent: {
    mesh: [
      "rgba(254,178,178,0.22)",
      "rgba(252,95,95,0.20)",
      "rgba(255,205,205,0.20)",
      "rgba(254,132,132,0.20)",
      "rgba(225,45,45,0.16)",
    ],
    orb1: "rgba(252,165,165,0.30)",
    orb2: "rgba(253,164,175,0.30)",
    swatchMesh: [
      "rgba(254,178,178,0.95)",
      "rgba(252,95,95,0.92)",
      "rgba(255,205,205,0.94)",
      "rgba(254,132,132,0.93)",
      "rgba(225,45,45,0.9)",
    ],
    titleGradient: "linear-gradient(to right, #ffffff, #ffe4e6, #fecdd3)",
    titleGlow: "rgba(252, 95, 95, 0.40)",
    backdropGlow: "linear-gradient(to right, rgba(252, 95, 95, 0.22), rgba(244, 63, 94, 0.18))",
    accentText: "#fecdd3",
  },
  sunset: {
    mesh: [
      "rgba(254,202,202,0.20)",
      "rgba(253,186,116,0.24)",
      "rgba(249,168,212,0.22)",
      "rgba(254,215,170,0.24)",
      "rgba(251,113,133,0.18)",
    ],
    orb1: "rgba(253,186,116,0.30)",
    orb2: "rgba(253,164,175,0.30)",
    swatchMesh: [
      "rgba(254,202,202,0.94)",
      "rgba(253,186,116,0.96)",
      "rgba(249,168,212,0.95)",
      "rgba(254,215,170,0.96)",
      "rgba(251,113,133,0.92)",
    ],
    titleGradient: "linear-gradient(to right, #ffffff, #ffedd5, #fed7aa)",
    titleGlow: "rgba(251, 146, 60, 0.40)",
    backdropGlow: "linear-gradient(to right, rgba(251, 146, 60, 0.25), rgba(251, 113, 133, 0.18))",
    accentText: "#fed7aa",
  },
  ocean: {
    mesh: [
      "rgba(165,243,252,0.22)",
      "rgba(147,197,253,0.24)",
      "rgba(110,231,183,0.18)",
      "rgba(191,219,254,0.22)",
      "rgba(103,232,249,0.18)",
    ],
    orb1: "rgba(103,232,249,0.30)",
    orb2: "rgba(125,211,252,0.30)",
    swatchMesh: [
      "rgba(165,243,252,0.95)",
      "rgba(147,197,253,0.96)",
      "rgba(110,231,183,0.92)",
      "rgba(191,219,254,0.95)",
      "rgba(103,232,249,0.92)",
    ],
    titleGradient: "linear-gradient(to right, #ffffff, #e0f2fe, #bae6fd)",
    titleGlow: "rgba(56, 189, 248, 0.40)",
    backdropGlow: "linear-gradient(to right, rgba(56, 189, 248, 0.22), rgba(110, 231, 183, 0.18))",
    accentText: "#bae6fd",
  },
  violet: {
    mesh: [
      "rgba(233,213,255,0.24)",
      "rgba(196,181,253,0.26)",
      "rgba(232,121,249,0.18)",
      "rgba(129,140,248,0.20)",
      "rgba(167,139,250,0.22)",
    ],
    orb1: "rgba(240,171,252,0.30)",
    orb2: "rgba(196,181,253,0.30)",
    swatchMesh: [
      "rgba(233,213,255,0.96)",
      "rgba(196,181,253,0.97)",
      "rgba(232,121,249,0.92)",
      "rgba(129,140,248,0.93)",
      "rgba(167,139,250,0.95)",
    ],
    titleGradient: "linear-gradient(to right, #ffffff, #f3e8ff, #e9d5ff)",
    titleGlow: "rgba(192, 132, 252, 0.40)",
    backdropGlow: "linear-gradient(to right, rgba(192, 132, 252, 0.24), rgba(232, 121, 249, 0.18))",
    accentText: "#e9d5ff",
  },
  mono: {
    mesh: [
      "rgba(255,255,255,0.13)",
      "rgba(212,212,216,0.12)",
      "rgba(161,161,170,0.10)",
      "rgba(228,228,231,0.12)",
      "rgba(244,244,245,0.10)",
    ],
    orb1: "rgba(212,212,216,0.25)",
    orb2: "rgba(228,228,231,0.25)",
    swatchMesh: [
      "rgba(255,255,255,0.9)",
      "rgba(212,212,216,0.88)",
      "rgba(161,161,170,0.85)",
      "rgba(228,228,231,0.88)",
      "rgba(244,244,245,0.86)",
    ],
    titleGradient: "linear-gradient(to right, #ffffff, #f4f4f5, #e4e4e7)",
    titleGlow: "rgba(255, 255, 255, 0.35)",
    backdropGlow: "linear-gradient(to right, rgba(255, 255, 255, 0.14), rgba(212, 212, 216, 0.10))",
    accentText: "#f4f4f5",
  },
};

export const WAVE_PRESET_IDS = ["accent", "sunset", "ocean", "violet", "mono", "custom"] as const;

export function getWavePalette(
  waveColor = "accent",
  customColors: [string, string] = DEFAULT_WAVE_CUSTOM_COLORS,
): WavePalette {
  if (waveColor === "custom") {
    const c1 = customColors?.[0] || DEFAULT_WAVE_CUSTOM_COLORS[0];
    const c2 = customColors?.[1] || DEFAULT_WAVE_CUSTOM_COLORS[1];
    const mid = interpolateHex(c1, c2, 0.5);
    const light1 = lightenHex(c1, 0.55);
    const light2 = lightenHex(c2, 0.55);

    return {
      id: "custom",
      mesh: [
        hexToRgba(lightenHex(c1, 0.25), 0.22),
        hexToRgba(c1, 0.20),
        hexToRgba(mid, 0.20),
        hexToRgba(lightenHex(c2, 0.25), 0.20),
        hexToRgba(c2, 0.16),
      ],
      orb1Style: { background: `radial-gradient(circle, ${hexToRgba(c1, 0.45)} 0%, transparent 70%)` },
      orb2Style: { background: `radial-gradient(circle, ${hexToRgba(c2, 0.45)} 0%, transparent 70%)` },
      previewGradient: `linear-gradient(135deg, ${c1}, ${c2})`,
      titleGradient: `linear-gradient(to right, #ffffff, ${light1}, ${light2})`,
      titleGlow: hexToRgba(c1, 0.45),
      backdropGlow: `linear-gradient(to right, ${hexToRgba(c1, 0.25)}, ${hexToRgba(c2, 0.20)})`,
      accentText: light1,
    };
  }

  const preset = PRESET_WAVE_PALETTES[waveColor] ?? PRESET_WAVE_PALETTES.accent;
  return {
    id: waveColor,
    mesh: preset.mesh,
    orb1Style: { background: `radial-gradient(circle, ${preset.orb1} 0%, transparent 70%)` },
    orb2Style: { background: `radial-gradient(circle, ${preset.orb2} 0%, transparent 70%)` },
    previewGradient: `linear-gradient(135deg, ${preset.swatchMesh.join(", ")})`,
    titleGradient: preset.titleGradient,
    titleGlow: preset.titleGlow,
    backdropGlow: preset.backdropGlow,
    accentText: preset.accentText,
  };
}
