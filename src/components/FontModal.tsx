import { useEffect, useMemo, useRef, useState } from "react";
import { Check, FolderOpen, Globe, Loader2, RotateCcw, Search, Trash2, Type, Upload, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { cn } from "../lib/format";
import { useFontModal } from "../lib/fontModal";
import {
  GOOGLE_FONTS_CATALOG,
  type GoogleFontItem,
  applyFontSettings,
  fetchGoogleFontsCatalog,
} from "../lib/font";
import {
  type StoredFont,
  deleteCustomFont,
  getAllCustomFonts,
  saveCustomFont,
} from "../lib/fontStorage";

export function FontModal() {
  const { t } = useTranslation();
  const { open, setOpen } = useFontModal();
  const config = useConfig((s) => s.config);
  const updateConfig = useConfig((s) => s.update);

  const currentFamily = config.customFontFamily || null;
  const currentSource = config.customFontSource || "default";
  const currentScale = config.fontSizeScale ?? 1.0;

  const [activeTab, setActiveTab] = useState<"google" | "custom">("google");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [onlyCyrillic, setOnlyCyrillic] = useState<boolean>(false);
  const [visibleLimit, setVisibleLimit] = useState<number>(40);

  const [googleFonts, setGoogleFonts] = useState<GoogleFontItem[]>(GOOGLE_FONTS_CATALOG);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [storedFonts, setStoredFonts] = useState<StoredFont[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load custom fonts from IndexedDB and fetch live Google Fonts
  useEffect(() => {
    if (open) {
      void getAllCustomFonts().then(setStoredFonts);
      setLoadingCatalog(true);
      fetchGoogleFontsCatalog()
        .then((fonts) => {
          if (fonts && fonts.length > 0) {
            setGoogleFonts(fonts);
          }
        })
        .catch(() => {})
        .finally(() => {
          setLoadingCatalog(false);
        });
    }
  }, [open]);

  // Reset pagination when search or category changes
  useEffect(() => {
    setVisibleLimit(40);
  }, [searchQuery, selectedCategory, onlyCyrillic]);

  // Filter Google Fonts
  const filteredGoogleFonts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return googleFonts.filter((f) => {
      if (selectedCategory !== "all" && f.category !== selectedCategory) return false;
      if (onlyCyrillic && !f.subsets.includes("cyrillic")) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [googleFonts, searchQuery, selectedCategory, onlyCyrillic]);

  const displayedGoogleFonts = useMemo(() => {
    return filteredGoogleFonts.slice(0, visibleLimit);
  }, [filteredGoogleFonts, visibleLimit]);

  if (!open) return null;

  const handleSelectDefault = () => {
    const newConfig = {
      ...config,
      customFontFamily: null,
      customFontSource: "default" as const,
      customFontUrl: null,
    };
    updateConfig({
      customFontFamily: null,
      customFontSource: "default",
      customFontUrl: null,
    });
    void applyFontSettings(newConfig);
  };

  const handleSelectGoogleFont = (font: GoogleFontItem) => {
    const newConfig = {
      ...config,
      customFontFamily: font.name,
      customFontSource: "google" as const,
      customFontUrl: null,
    };
    updateConfig({
      customFontFamily: font.name,
      customFontSource: "google",
      customFontUrl: null,
    });
    void applyFontSettings(newConfig);
  };

  const handleSelectStoredFont = (stored: StoredFont) => {
    const newConfig = {
      ...config,
      customFontFamily: stored.name,
      customFontSource: "custom" as const,
      customFontUrl: null,
    };
    updateConfig({
      customFontFamily: stored.name,
      customFontSource: "custom",
      customFontUrl: null,
    });
    void applyFontSettings(newConfig);
  };

  const handleScaleChange = (scale: number) => {
    const rounded = Math.round(scale * 100) / 100;
    const newConfig = { ...config, fontSizeScale: rounded };
    updateConfig({ fontSizeScale: rounded });
    void applyFontSettings(newConfig);
  };

  const handleResetAll = () => {
    const newConfig = {
      ...config,
      customFontFamily: null,
      customFontSource: "default" as const,
      customFontUrl: null,
      fontSizeScale: 1.0,
    };
    updateConfig({
      customFontFamily: null,
      customFontSource: "default",
      customFontUrl: null,
      fontSizeScale: 1.0,
    });
    void applyFontSettings(newConfig);
  };

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    const ext = file.name.split(".").pop()?.toLowerCase();
    let format = "truetype";
    if (ext === "otf") format = "opentype";
    else if (ext === "woff") format = "woff";
    else if (ext === "woff2") format = "woff2";
    else if (ext !== "ttf") {
      setUploadError(t("font.errorFormats", "Only .ttf, .otf, .woff, .woff2 fonts are supported"));
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const fontName = file.name.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_\-\s]/g, "");
      const stored = await saveCustomFont(fontName, file.name, format, buffer);
      setStoredFonts((prev) => [stored, ...prev.filter((p) => p.name !== fontName)]);
      handleSelectStoredFont(stored);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t("font.errorUpload", "Failed to load font file"));
    }
  };

  const handleDeleteCustomFont = async (name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteCustomFont(name);
      setStoredFonts((prev) => prev.filter((p) => p.name !== name));
      if (currentFamily === name) {
        handleSelectDefault();
      }
    } catch {}
  };

  const categories: { id: string; label: string }[] = [
    { id: "all", label: t("font.allCategories", "All") },
    { id: "sans-serif", label: t("font.sansSerif", "Sans Serif") },
    { id: "serif", label: t("font.serif", "Serif") },
    { id: "display", label: t("font.display", "Display") },
    { id: "monospace", label: t("font.monospace", "Mono") },
    { id: "handwriting", label: t("font.handwriting", "Handwriting") },
  ];

  return (
    <div
      className={cn(
        "dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4",
      )}
      onClick={() => setOpen(false)}
    >
      <div
        className={cn(
          "relative flex w-full max-w-xl max-h-[92vh] overflow-y-auto flex-col rounded-2xl border p-6 shadow-2xl fade-in transition-colors",
          "dialog-surface border-white/10",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.06] border border-white/10 text-white">
              <Type size={20} className="text-accent" />
            </div>
            <div>
              <h2 className="font-syncopate text-base font-bold uppercase tracking-wider text-text-1">
                {t("font.title", "FONT & TYPOGRAPHY")}
              </h2>
              <p className="text-xs text-text-3">
                {t("font.subtitle", "Interface typography, Google Fonts & scaling")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetAll}
              title={t("font.reset", "Reset font and scale")}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/[0.05] text-text-2 hover:bg-white/[0.1] hover:text-white text-xs font-semibold raised transition-colors border border-white/10 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>{t("font.reset", "Reset")}</span>
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05] text-text-2 hover:bg-white/[0.1] hover:text-white transition-colors border border-white/10 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 1. Font Size / Scale Section */}
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-text-1">
                {t("font.scale", "Interface Scale")}
              </span>
              <span className="text-[10px] text-text-3">
                {t("font.scaleDesc", "Proportional text scale across the player")}
              </span>
            </div>
            <span className="font-semibold tabular-nums text-xs px-2 py-0.5 rounded bg-white/[0.06] border border-white/10 text-accent">
              {Math.round(currentScale * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-4 pt-1">
            <input
              type="range"
              min={0.8}
              max={1.25}
              step={0.05}
              value={currentScale}
              onChange={(e) => handleScaleChange(parseFloat(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/[0.1] accent-accent outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-1 pt-1">
            {[
              { label: t("font.scaleSmall", "Small (85%)"), val: 0.85 },
              { label: t("font.scaleDefault", "Default (100%)"), val: 1.0 },
              { label: t("font.scaleLarge", "Large (115%)"), val: 1.15 },
            ].map((item) => (
              <button
                key={item.val}
                type="button"
                onClick={() => handleScaleChange(item.val)}
                className={cn(
                  "px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer",
                  Math.abs(currentScale - item.val) < 0.02
                    ? "bg-accent text-white font-semibold shadow-sm"
                    : "bg-white/[0.04] text-text-2 hover:bg-white/[0.08] hover:text-text-1",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* 2. Source Selection Tabs */}
        <div className="mt-4 flex items-center gap-2 border-b border-white/10 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab("google")}
            className={cn(
              "px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5",
              activeTab === "google"
                ? "bg-text-1 text-black font-bold shadow-sm"
                : "text-text-2 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <Globe size={13} />
            <span>Google Fonts</span>
            <span className="text-[10px] opacity-75 tabular-nums">
              ({googleFonts.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("custom")}
            className={cn(
              "px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5",
              activeTab === "custom"
                ? "bg-text-1 text-black font-bold shadow-sm"
                : "text-text-2 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            <Upload size={13} />
            <span>{t("font.customTab", "Custom Font File")}</span>
          </button>

          {/* Default Inter button */}
          <button
            type="button"
            onClick={handleSelectDefault}
            className={cn(
              "ml-auto px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer",
              currentSource === "default"
                ? "border-accent text-accent bg-accent/10"
                : "border-white/10 text-text-3 hover:border-white/20 hover:text-text-2",
            )}
          >
            {currentSource === "default" ? "✓ Inter Variable (Default)" : "Inter Variable (Default)"}
          </button>
        </div>

        {/* Tab 1: Google Fonts */}
        {activeTab === "google" && (
          <div className="mt-3 flex flex-col gap-3">
            {/* Search Input */}
            <div className="relative flex items-center">
              <Search size={15} className="absolute left-3 text-text-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("font.searchPlaceholder", "Search fonts (Montserrat, Roboto, Golos Text...)")}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pl-9 pr-8 text-xs text-text-1 placeholder:text-text-3 focus:border-accent/60 focus:bg-white/[0.07] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 text-text-3 hover:text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Category & Cyrillic Filter Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCategory(c.id)}
                  className={cn(
                    "px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer",
                    selectedCategory === c.id
                      ? "bg-accent text-white font-semibold"
                      : "bg-white/[0.04] text-text-3 hover:bg-white/[0.08] hover:text-text-2",
                  )}
                >
                  {c.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setOnlyCyrillic((prev) => !prev)}
                className={cn(
                  "ml-auto px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer flex items-center gap-1",
                  onlyCyrillic
                    ? "border-accent bg-accent/15 text-accent font-semibold"
                    : "border-white/10 bg-white/[0.03] text-text-3 hover:text-text-2",
                )}
              >
                <span>{t("font.cyrillicOnly", "Cyrillic")}</span>
                {onlyCyrillic && <Check size={11} />}
              </button>
            </div>

            {/* Status bar */}
            <div className="flex items-center justify-between text-[11px] text-text-3 px-1">
              <span>
                {filteredGoogleFonts.length} {t("font.fontsCount", "fonts")}
              </span>
              {loadingCatalog && (
                <span className="flex items-center gap-1 text-accent">
                  <Loader2 size={11} className="animate-spin" />
                  <span>{t("font.fetchingCatalog", "Loading Google Fonts catalog...")}</span>
                </span>
              )}
            </div>

            {/* Google Fonts Grid */}
            <div className="grid max-h-60 grid-cols-1 sm:grid-cols-2 gap-2 overflow-y-auto pr-1">
              {displayedGoogleFonts.map((font) => {
                const isSelected = currentSource === "google" && currentFamily === font.name;
                const hasCyrillic = font.subsets.includes("cyrillic");
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => handleSelectGoogleFont(font)}
                    className={cn(
                      "flex flex-col text-left rounded-xl border p-2.5 transition-all cursor-pointer relative",
                      isSelected
                        ? "border-accent bg-accent/20 shadow-sm"
                        : "border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.07]",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-text-1 truncate pr-2">{font.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {hasCyrillic && (
                          <span className="text-[9px] font-semibold text-accent/90 px-1 py-0.2 rounded bg-accent/10 border border-accent/20">
                            CYR
                          </span>
                        )}
                        <span className="text-[9px] uppercase tracking-wider text-text-3 px-1.5 py-0.5 rounded bg-white/[0.06]">
                          {font.category}
                        </span>
                      </div>
                    </div>
                    {font.description ? (
                      <p className="mt-0.5 text-[10px] text-text-3 line-clamp-1">{font.description}</p>
                    ) : (
                      <p className="mt-0.5 text-[10px] text-text-3">Google Font #{font.popularity}</p>
                    )}
                    {isSelected && (
                      <div className="absolute top-2 right-2 text-accent">
                        <Check size={14} />
                      </div>
                    )}
                  </button>
                );
              })}

              {filteredGoogleFonts.length === 0 && (
                <div className="col-span-2 py-6 text-center text-xs text-text-3">
                  {t("font.notFound", "No fonts found")}
                </div>
              )}
            </div>

            {/* Load More Button */}
            {visibleLimit < filteredGoogleFonts.length && (
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 40)}
                className="w-full py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-text-2 hover:text-text-1 text-xs font-semibold border border-white/10 transition-colors cursor-pointer"
              >
                {t("font.loadMore", "Show more (+40)")}
              </button>
            )}
          </div>
        )}

        {/* Tab 2: Upload Custom Font */}
        {activeTab === "custom" && (
          <div className="mt-3 flex flex-col gap-3">
            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files[0];
                if (file) void handleFileUpload(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors cursor-pointer",
                dragOver
                  ? "border-accent bg-accent/10"
                  : "border-white/15 bg-white/[0.02] hover:border-white/30 hover:bg-white/[0.05]",
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileUpload(file);
                }}
                className="hidden"
              />
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.06] text-text-2">
                <Upload size={18} className="text-accent" />
              </div>
              <div>
                <p className="text-xs font-semibold text-text-1">
                  {t("font.uploadTitle", "Click or drag font file here")}
                </p>
                <p className="text-[10px] text-text-3 mt-0.5">
                  {t("font.uploadFormats", "Supports TTF, OTF, WOFF, WOFF2 files")}
                </p>
              </div>
            </div>

            {uploadError && (
              <p className="text-xs text-accent font-medium px-1">{uploadError}</p>
            )}

            {/* List of stored custom fonts */}
            {storedFonts.length > 0 && (
              <div className="flex flex-col gap-1.5 mt-1">
                <span className="text-[11px] font-semibold text-text-3 uppercase tracking-wider px-1">
                  {t("font.savedFonts", "Uploaded Fonts")}
                </span>
                <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {storedFonts.map((sf) => {
                    const isSelected = currentSource === "custom" && currentFamily === sf.name;
                    return (
                      <div
                        key={sf.name}
                        onClick={() => handleSelectStoredFont(sf)}
                        className={cn(
                          "flex items-center justify-between rounded-xl border p-2.5 transition-all cursor-pointer",
                          isSelected
                            ? "border-accent bg-accent/20"
                            : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.06]",
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FolderOpen size={16} className={isSelected ? "text-accent" : "text-text-3"} />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-text-1 truncate">{sf.name}</p>
                            <p className="text-[10px] text-text-3 truncate">{sf.fileName}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isSelected && <span className="text-[10px] font-bold text-accent">{t("font.activeBadge", "Active")}</span>}
                          <button
                            type="button"
                            onClick={(e) => void handleDeleteCustomFont(sf.name, e)}
                            title={t("font.deleteFont", "Delete font")}
                            className="text-text-3 hover:text-accent p-1 transition-colors cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. Live Preview Card */}
        <div className="mt-4 flex flex-col gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-text-3">
              {t("font.previewTitle", "Live Preview")}
            </span>
            <span className="text-[11px] font-medium text-text-2">
              {currentFamily || "Inter Variable (Default)"}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-text-1">
              {t("font.previewSample1", "The quick brown fox jumps over the lazy dog.")}
            </p>
            <p className="text-xs text-text-2">
              {t("font.previewSample2", "Sphinx of black quartz, judge my vow. 0123456789")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
