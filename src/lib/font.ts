import { getCustomFont } from "./fontStorage";
import type { AppConfig } from "./types";

export interface GoogleFontItem {
  id: string;
  name: string;
  category: "sans-serif" | "monospace" | "display" | "serif" | "handwriting";
  description?: string;
  subsets: string[];
  popularity: number;
}

export type GoogleFontMeta = GoogleFontItem;

/**
 * High-quality popular fallback fonts available immediately without network.
 */
export const GOOGLE_FONTS_CATALOG: GoogleFontItem[] = [
  {
    id: "Montserrat",
    name: "Montserrat",
    category: "sans-serif",
    description: "Geometric sans-serif inspired by urban Buenos Aires signage",
    subsets: ["latin", "cyrillic"],
    popularity: 4,
  },
  {
    id: "Roboto",
    name: "Roboto",
    category: "sans-serif",
    description: "Classic neo-grotesque with smooth, modern curves",
    subsets: ["latin", "cyrillic"],
    popularity: 1,
  },
  {
    id: "Manrope",
    name: "Manrope",
    category: "sans-serif",
    description: "Modern ultra-clean geometric sans for user interfaces",
    subsets: ["latin", "cyrillic"],
    popularity: 58,
  },
  {
    id: "Golos Text",
    name: "Golos Text",
    category: "sans-serif",
    description: "Engineered for maximum legibility across Cyrillic and Latin",
    subsets: ["latin", "cyrillic"],
    popularity: 120,
  },
  {
    id: "Rubik",
    name: "Rubik",
    category: "sans-serif",
    description: "Soft geometric sans with rounded corners",
    subsets: ["latin", "cyrillic"],
    popularity: 18,
  },
  {
    id: "Open Sans",
    name: "Open Sans",
    category: "sans-serif",
    description: "Humanist sans-serif with an open, friendly appearance",
    subsets: ["latin", "cyrillic"],
    popularity: 2,
  },
  {
    id: "Raleway",
    name: "Raleway",
    category: "sans-serif",
    description: "Elegant display sans for titles and headings",
    subsets: ["latin", "cyrillic"],
    popularity: 15,
  },
  {
    id: "Poppins",
    name: "Poppins",
    category: "sans-serif",
    description: "Geometric sans based on pure circles",
    subsets: ["latin"],
    popularity: 5,
  },
  {
    id: "Nunito",
    name: "Nunito",
    category: "sans-serif",
    description: "Friendly rounded sans-serif with great readability",
    subsets: ["latin", "cyrillic"],
    popularity: 22,
  },
  {
    id: "Comfortaa",
    name: "Comfortaa",
    category: "display",
    description: "Smooth curved futuristic display font",
    subsets: ["latin", "cyrillic"],
    popularity: 85,
  },
  {
    id: "Unbounded",
    name: "Unbounded",
    category: "display",
    description: "Wide modern accent typeface for bold design",
    subsets: ["latin", "cyrillic"],
    popularity: 160,
  },
  {
    id: "Oswald",
    name: "Oswald",
    category: "display",
    description: "Condensed display typeface inspired by classic posters",
    subsets: ["latin", "cyrillic"],
    popularity: 11,
  },
  {
    id: "Playfair Display",
    name: "Playfair Display",
    category: "serif",
    description: "High-contrast premium transitional serif",
    subsets: ["latin", "cyrillic"],
    popularity: 14,
  },
  {
    id: "JetBrains Mono",
    name: "JetBrains Mono",
    category: "monospace",
    description: "Professional monospaced font tailored for code",
    subsets: ["latin", "cyrillic"],
    popularity: 110,
  },
  {
    id: "Fira Code",
    name: "Fira Code",
    category: "monospace",
    description: "Popular coding monospace with programming ligatures",
    subsets: ["latin", "cyrillic"],
    popularity: 105,
  },
  {
    id: "Caveat",
    name: "Caveat",
    category: "handwriting",
    description: "Playful handwritten script with casual energy",
    subsets: ["latin", "cyrillic"],
    popularity: 42,
  },
  {
    id: "Press Start 2P",
    name: "Press Start 2P",
    category: "display",
    description: "Retro 8-bit arcade pixel font",
    subsets: ["latin", "cyrillic"],
    popularity: 195,
  },
];

let memoryCatalog: GoogleFontItem[] | null = null;
const CACHE_STORAGE_KEY = "yoxium_google_fonts_metadata_v1";
const CACHE_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

function normalizeCategory(cat: string): "sans-serif" | "monospace" | "display" | "serif" | "handwriting" {
  const lower = (cat || "").toLowerCase();
  if (lower.includes("sans")) return "sans-serif";
  if (lower.includes("serif")) return "serif";
  if (lower.includes("mono")) return "monospace";
  if (lower.includes("hand") || lower.includes("script")) return "handwriting";
  return "display";
}

/**
 * Fetches the live Google Fonts catalog directly from Google Fonts metadata API.
 * Uses memory and localStorage cache to guarantee instant loading and offline capability.
 */
export async function fetchGoogleFontsCatalog(force = false): Promise<GoogleFontItem[]> {
  if (!force && memoryCatalog && memoryCatalog.length > 0) {
    return memoryCatalog;
  }

  // Try reading local storage cache
  if (!force) {
    try {
      const raw = localStorage.getItem(CACHE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.fonts) && Date.now() - (parsed.time || 0) < CACHE_TTL_MS) {
          memoryCatalog = parsed.fonts;
          return parsed.fonts;
        }
      }
    } catch {
      // ignore JSON parse error
    }
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch("https://fonts.google.com/metadata/fonts", {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    if (!data || !Array.isArray(data.familyMetadataList)) {
      throw new Error("Invalid Google Fonts metadata structure");
    }

    const items: GoogleFontItem[] = data.familyMetadataList.map((item: any) => ({
      id: item.family,
      name: item.family,
      category: normalizeCategory(item.category),
      subsets: Array.isArray(item.subsets) ? item.subsets : [],
      popularity: typeof item.popularity === "number" ? item.popularity : 9999,
    }));

    // Sort by popularity ascending (most popular first)
    items.sort((a, b) => a.popularity - b.popularity);

    memoryCatalog = items;

    try {
      localStorage.setItem(
        CACHE_STORAGE_KEY,
        JSON.stringify({ time: Date.now(), fonts: items }),
      );
    } catch {
      // storage quota limit may occur, ignore
    }

    return items;
  } catch (err) {
    console.warn("Could not fetch live Google Fonts, using cached/fallback catalog:", err);
    if (memoryCatalog && memoryCatalog.length > 0) {
      return memoryCatalog;
    }
    return GOOGLE_FONTS_CATALOG;
  }
}

let loadedCustomFontName: string | null = null;
let currentAppliedFontKey: string | null = null;
let currentAppliedScale: number | null = null;

export function ensureGoogleFontLink(fontName: string) {
  let link = document.getElementById("yoxium-google-font") as HTMLLinkElement | null;
  const encodedName = encodeURIComponent(fontName).replace(/%20/g, "+");
  const href = `https://fonts.googleapis.com/css2?family=${encodedName}:wght@300;400;500;600;700;800&display=swap`;

  if (!link) {
    link = document.createElement("link");
    link.id = "yoxium-google-font";
    link.rel = "stylesheet";
    link.media = "print";
    link.onload = () => {
      if (link) link.media = "all";
    };
    link.href = href;
    document.head.appendChild(link);
  } else if (link.href !== href) {
    link.media = "print";
    link.onload = () => {
      if (link) link.media = "all";
    };
    link.href = href;
  }
}

function removeGoogleFontLink() {
  const link = document.getElementById("yoxium-google-font");
  if (link) {
    link.remove();
  }
}

export async function applyFontSettings(config: AppConfig): Promise<void> {
  const root = document.documentElement;

  // 1. Font Size / Scale
  const scale = config.fontSizeScale ?? 1.0;
  if (scale !== currentAppliedScale) {
    if (scale !== 1.0) {
      root.style.fontSize = `${Math.round(scale * 100)}%`;
    } else {
      root.style.removeProperty("font-size");
    }
    currentAppliedScale = scale;
  }

  // 2. Custom Font Family
  const fontFamily = config.customFontFamily || null;
  const source = config.customFontSource ?? "default";
  const targetKey = fontFamily && source !== "default" ? `${source}:${fontFamily}` : "default";

  if (targetKey === currentAppliedFontKey) {
    return;
  }
  currentAppliedFontKey = targetKey;

  if (!fontFamily || source === "default") {
    root.style.removeProperty("--font-custom");
    removeGoogleFontLink();
    loadedCustomFontName = null;
    return;
  }

  if (source === "google") {
    ensureGoogleFontLink(fontFamily);
    root.style.setProperty("--font-custom", `"${fontFamily}", "Inter Variable", sans-serif`);
    loadedCustomFontName = fontFamily;
    return;
  }

  if (source === "custom" || source === "local") {
    removeGoogleFontLink();
    if (loadedCustomFontName !== fontFamily) {
      try {
        const stored = await getCustomFont(fontFamily);
        if (stored && stored.buffer) {
          const fontFace = new FontFace(fontFamily, stored.buffer);
          await fontFace.load();
          document.fonts.add(fontFace);
          loadedCustomFontName = fontFamily;
        }
      } catch (err) {
        console.warn("Failed to load custom font from IndexedDB:", err);
      }
    }
    root.style.setProperty("--font-custom", `"${fontFamily}", "Inter Variable", sans-serif`);
  }
}
