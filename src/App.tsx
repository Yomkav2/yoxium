import { useLocalMusic } from "./lib/localMusic";
import { LocalTrackEditor } from "./components/LocalTrackEditor";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { HashRouter, Route, Routes } from "react-router";
import { TriangleAlert, Upload } from "lucide-react";
import { ContextMenu } from "./components/ContextMenu";
import { CoverModal } from "./components/CoverModal";
import { DynamicArtworkBackdrop } from "./components/DynamicArtworkBackdrop";
import { GlassScene } from "./components/GlassScene";
import { CommunityLinks } from "./components/CommunityLinks";
import { SharedPlaylist, SharedPlaylistImport } from "./pages/SharedPlaylist";
import { EqualizerModal } from "./components/EqualizerModal";
import { FontModal } from "./components/FontModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LiquidGlassBottomNav } from "./components/LiquidGlassBottomNav";
import { MobilePlayerBar } from "./components/MobilePlayerBar";
import { PlayerBar } from "./components/PlayerBar";
import { QueueDrawer } from "./components/QueueDrawer";
import { RainBackdrop } from "./components/RainBackdrop";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { Toast } from "./components/Toast";
import { UpdateBanner, UpdateDialog } from "./components/UpdateDialog";
import { Visualizer } from "./components/Visualizer";
import { ZenMode } from "./components/ZenMode";
import { startPeriodicUpdateCheck } from "./lib/updater";
import { useAlbums, useToast } from "./lib/albums";
import { useConfig } from "./lib/config";
import { useEqualizerModal } from "./lib/equalizerModal";
import { cn } from "./lib/format";
import { ipc } from "./lib/ipc";
import { useLikes } from "./lib/likes";
import { useLibrary, useSoundCloud, useSpotify, useYandex } from "./lib/library";
import { usePinned } from "./lib/pinned";
import { currentTrack, ensureAnalyser, usePlayer } from "./lib/player";
import { useQueueDrawer } from "./lib/queueDrawer";
import { startRpcSync } from "./lib/rpc";
import { startApiSync } from "./lib/api_sync";
import { useShortcutsDialog } from "./lib/shortcutsDialog";
import { useIsMobile } from "./lib/useIsMobile";
import { useYoxiumAuth } from "./lib/yoxiumAuth";
import yoxiumLogo from "./assets/logo.png";
import { AlbumPage, NewAlbumPage } from "./pages/Albums";
import { ArtistPage } from "./pages/Artist";
import { Stations, GenreStation } from "./pages/Stations";
import { useParams } from "react-router";
import { Home } from "./pages/Home";
import { Liked } from "./pages/Liked";
import { LocalMusicPage } from "./pages/LocalMusic";
import { MiniPlayer } from "./pages/MiniPlayer";
import { PlaylistPage } from "./pages/Playlist";
import { PlaylistsPage } from "./pages/Playlists";
import { Search } from "./pages/Search";
import { Settings } from "./pages/Settings";
import { Stats } from "./pages/Stats";
import { applyAccentColor, applyAppTheme } from "./lib/theme";
import { applyAnimationSettings } from "./lib/animation";
import { applyFontSettings } from "./lib/font";

/** Accent glow bleeding in from the top-left corner, right behind the logo. */
function GlowBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[140px]"
      style={{
        background:
          "radial-gradient(260px 130px at 40px 0%, color-mix(in srgb, var(--color-accent) 8%, transparent), color-mix(in srgb, var(--color-accent) 2%, transparent) 50%, transparent 75%)",
      }}
    />
  );
}

/** User-configured backdrop image/GIF with opacity and blur. */
function CustomBackdrop() {
  const bgStyle = useConfig((s) => s.config.bgStyle ?? "default");
  const bg = useConfig((s) => s.config.customBackground);
  const opacity = useConfig((s) => s.config.backgroundOpacity ?? 0.35);
  const blur = useConfig((s) => s.config.backgroundBlur ?? 0);

  if (!bg || bgStyle === "dynamic") return null;

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <div
        className="absolute -inset-6 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: `url("${bg}")`,
          opacity,
          filter: blur > 0 ? `blur(${blur}px)` : undefined,
        }}
      />
    </div>
  );
}

/** Global drag-and-drop overlay: drop any image/GIF anywhere to set the background. */
function useGlobalDrop() {
  const [isDragging, setIsDragging] = useState(false);
  const dragCount = useRef(0);

  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (document.querySelector('[data-album-cover]')) return;
      e.preventDefault();
      dragCount.current++;
      if (e.dataTransfer?.types.includes("Files")) setIsDragging(true);
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCount.current--;
      if (dragCount.current <= 0) {
        dragCount.current = 0;
        setIsDragging(false);
      }
    };
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCount.current = 0;
      setIsDragging(false);
      if (document.querySelector('[data-album-cover]')) return;
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            useConfig.getState().update({ customBackground: reader.result as string });
          }
        };
        reader.readAsDataURL(file);
      }
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  return isDragging;
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) {
        return;
      }
      const p = usePlayer.getState();

      // Help modal (? or Shift+/)
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        useShortcutsDialog.getState().toggle();
        return;
      }

      // Escape handles modals in order
      if (e.key === "Escape") {
        if (useShortcutsDialog.getState().open) {
          useShortcutsDialog.getState().setOpen(false);
          return;
        }
        if (useEqualizerModal.getState().open) {
          useEqualizerModal.getState().setOpen(false);
          return;
        }
        if (useQueueDrawer.getState().open) {
          useQueueDrawer.getState().setOpen(false);
          return;
        }
        if (p.zen) {
          p.setZen(false);
          return;
        }
      }

      // Guard against modifier combos for single key triggers
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === "Space") {
        e.preventDefault();
        p.toggle();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        p.seek(p.position + 5);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        p.seek(p.position - 5);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        p.setVolume(Math.min(1, p.volume + 0.05));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        p.setVolume(Math.max(0, p.volume - 0.05));
      } else if (e.key === "j" || e.key === "J" || e.key === "о" || e.key === "О") {
        p.prev();
      } else if (e.key === "k" || e.key === "K" || e.key === "л" || e.key === "Л") {
        p.next();
      } else if (e.key === "m" || e.key === "M" || e.key === "ь" || e.key === "Ь") {
        p.toggleMute();
      } else if (e.key === "l" || e.key === "L" || e.key === "д" || e.key === "Д") {
        const tr = currentTrack(p);
        if (tr) void useLikes.getState().toggle(tr);
      } else if (e.key === "q" || e.key === "Q" || e.key === "й" || e.key === "Й") {
        useQueueDrawer.getState().toggle();
      } else if (e.key === "z" || e.key === "Z" || e.key === "я" || e.key === "Я") {
        p.setZen(!p.zen);
      } else if (e.key === "/" || e.key === ".") {
        e.preventDefault();
        window.location.hash = "#/search";
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

interface SystemCheck {
  mediaOk: boolean;
  missing: string[];
}

const DEPS_COMMAND = "sudo pacman -S --needed gst-plugins-good gst-libav gst-plugins-bad";

function DepsBanner({ missing }: { missing: string[] }) {
  const { t } = useTranslation();
  return (
    <div className="relative z-20 flex items-start gap-3 border-b border-line bg-accent/10 px-4 py-2.5">
      <TriangleAlert size={18} className="mt-0.5 shrink-0 text-accent-strong" />
      <div className="min-w-0 text-[13px] leading-relaxed text-text-1">
        <p className="font-medium">{t("banner.mediaTitle")}</p>
        <p className="mt-0.5 text-text-2">
          {t("banner.mediaHint")}{" "}
          <code className="select-text rounded bg-surface-2 px-1.5 py-0.5 text-[12px] text-text-1">
            {DEPS_COMMAND}
          </code>
          <span className="text-text-3"> ({missing.join(", ")})</span>
        </p>
      </div>
    </div>
  );
}

export default function App() {
  useShortcuts();
  const isMobile = useIsMobile();
  const { t, i18n } = useTranslation();
  const [missingDeps, setMissingDeps] = useState<string[] | null>(null);
  const isDragging = useGlobalDrop();
  const isMini = window.location.hash.includes("/mini-player");
  const playerError = usePlayer((s) => s.error);
  const playingCover = usePlayer((s) => currentTrack(s)?.cover ?? null);
  const accentColor = useConfig((s) => s.config.accentColor);
  const appTheme = useConfig((s) => s.config.appTheme);
  const customAppTheme = useConfig((s) => s.config.customAppTheme);
  const animationPreset = useConfig((s) => s.config.animationPreset);
  const customAnimationDuration = useConfig((s) => s.config.customAnimationDuration);
  const customAnimationEasing = useConfig((s) => s.config.customAnimationEasing);
  const bgStyle = useConfig((s) => s.config.bgStyle ?? "default");
  const glassOpacity = useConfig((s) => s.config.glassOpacity ?? 0.4);
  const glassBlur = useConfig((s) => s.config.glassBlur ?? 20);
  const sidebarPosition = useConfig((s) => s.config.sidebarPosition ?? "left");
  const previousSidebarPosition = useRef(sidebarPosition);
  const playerPosition = useConfig(s => s.config.playerBarPosition ?? "bottom");
  const account = useYoxiumAuth((s) => s.user);
  const [intro, setIntro] = useState<"logo" | "wordmark" | "greeting" | "done">("logo");
  const customFontFamily = useConfig((s) => s.config.customFontFamily);
  const customFontSource = useConfig((s) => s.config.customFontSource);
  const fontSizeScale = useConfig((s) => s.config.fontSizeScale);

  useEffect(() => {
    if (previousSidebarPosition.current === sidebarPosition) return;
    previousSidebarPosition.current = sidebarPosition;
    useQueueDrawer.getState().setOpen(false);
  }, [sidebarPosition]);

  useEffect(() => {
    if (isMini) { setIntro("done"); return; }
    const steps: Array<["wordmark" | "greeting" | "done", number]> = isMobile
      ? [["greeting", 100], ["done", 1650]]
      : [["wordmark", 1050], ["greeting", 2350], ["done", 3900]];
    const timers = steps.map(([stage, delay]) => window.setTimeout(() => setIntro(stage), delay));
    return () => timers.forEach(window.clearTimeout);
  }, [isMobile, isMini]);

  // Portals (e.g. statistics tooltips) must inherit the same theme as the app.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("theme-glass", bgStyle === "glass");
    root.style.setProperty("--glass-opacity", String(glassOpacity));
    root.style.setProperty("--glass-opacity-2", String(Math.min(1, glassOpacity + 0.15)));
    root.style.setProperty("--glass-opacity-3", String(Math.min(1, glassOpacity + 0.25)));
    root.style.setProperty("--glass-blur", `${glassBlur}px`);
    root.style.setProperty("--glass-filter", glassBlur > 0 ? `blur(${glassBlur}px)` : "none");
  }, [bgStyle, glassOpacity, glassBlur]);

  useEffect(() => {
    applyAppTheme(appTheme, customAppTheme);
  }, [appTheme, customAppTheme]);

  useEffect(() => {
    applyAccentColor(accentColor);
  }, [accentColor]);

  // Sample the current artwork and tint the whole interface while dynamic mode is active.
  useEffect(() => {
    const root = document.documentElement;
    if (bgStyle !== "dynamic" || !playingCover) {
      root.style.removeProperty("--artwork-tint");
      applyAppTheme(appTheme, customAppTheme);
      applyAccentColor(accentColor);
      return;
    }
    let active = true;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!active) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 24;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return;
        context.drawImage(image, 0, 0, 24, 24);
        const pixels = context.getImageData(0, 0, 24, 24).data;
        let r = 0, g = 0, b = 0, count = 0;
        for (let i = 0; i < pixels.length; i += 16) {
          const brightness = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
          if (pixels[i + 3] < 180 || brightness < 24 || brightness > 235) continue;
          r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; count++;
        }
        if (!count) return;
        const red = Math.round(r / count), green = Math.round(g / count), blue = Math.round(b / count);
        const color = `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
        root.style.setProperty("--artwork-tint", color);
        root.style.setProperty("--color-bg", `color-mix(in srgb, ${color} 30%, var(--base-app-bg, #000000))`);
        root.style.setProperty("--theme-surface-1", `color-mix(in srgb, ${color} 28%, var(--base-theme-surface-1, #0a0a0a))`);
        root.style.setProperty("--theme-surface-2", `color-mix(in srgb, ${color} 30%, var(--base-theme-surface-2, #141414))`);
        root.style.setProperty("--theme-surface-3", `color-mix(in srgb, ${color} 32%, var(--base-theme-surface-3, #1d1d1d))`);
        root.style.setProperty("--theme-elevated", `color-mix(in srgb, ${color} 34%, var(--base-theme-elevated, #242424))`);
        root.style.setProperty("--color-line", `color-mix(in srgb, ${color} 32%, var(--base-theme-line, #252525))`);
        applyAccentColor(color);
      } catch { /* Cross origin artwork may not allow pixel sampling. */ }
    };
    image.src = playingCover;
    return () => { active = false; };
  }, [playingCover, bgStyle, accentColor, appTheme, customAppTheme]);

  useEffect(() => {
    if (playerError && !isMini) useToast.getState().show(t("player.retryPlayback"));
  }, [playerError, isMini, t]);

  useEffect(() => {
    applyAnimationSettings({ animationPreset, customAnimationDuration, customAnimationEasing });
  }, [animationPreset, customAnimationDuration, customAnimationEasing]);

  useEffect(() => {
    void applyFontSettings(useConfig.getState().config);
  }, [customFontFamily, customFontSource, fontSizeScale]);

  useEffect(() => {
    ensureAnalyser();
    usePlayer.getState().restoreSession();
    void useConfig.getState().load().then(() => {
      const { volume, muted, language, accentColor: loadedAccent } = useConfig.getState().config;
      if (language) void i18n.changeLanguage(language);
      applyAccentColor(loadedAccent);
      applyAnimationSettings(useConfig.getState().config);
      void applyFontSettings(useConfig.getState().config);
      usePlayer.getState().applyStoredAudio(volume, muted);
      startRpcSync();
      startApiSync();
    });
    void useYandex.getState().refresh().then(() => {
      void useLibrary.getState().load(true);
    });
    void useSoundCloud.getState().refresh().then(() => {
      void useLibrary.getState().load(true);
    });
    void useSpotify.getState().refresh().then(() => {
      void useLibrary.getState().load(true);
    });
    void useYoxiumAuth.getState().load();
    void useLikes.getState().load();
    void useAlbums.getState().load();
    void usePinned.getState().load();
    void useLocalMusic.getState().refreshDurations();
    // System application menu integration on first launch
    void ipc("check_or_install_system").catch(() => {});
    // Detect Linux systems where WebKit can't play media at all.
    void ipc<SystemCheck>("system_check")
      .then((check) => setMissingDeps(check.mediaOk ? [] : check.missing))
      .catch(() => {});
    const stopUpdater = startPeriodicUpdateCheck();

    const mediaHandler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      const p = usePlayer.getState();
      if (detail === "play_pause") {
        p.toggle();
      } else if (detail === "like") {
        const track = currentTrack(p);
        if (track) void useLikes.getState().toggle(track);
      } else if (detail === "play") {
        if (!p.playing) p.toggle();
      } else if (detail === "pause") {
        if (p.playing) p.toggle();
      } else if (detail === "next") {
        p.next();
      } else if (detail === "prev") {
        p.prev();
      } else if (typeof detail === "string" && detail.startsWith("seek:")) {
        const ms = Number(detail.slice(5));
        if (!isNaN(ms)) {
          p.seek(ms / 1000);
        }
      }
    };
    window.addEventListener("yoxium-media-action", mediaHandler);

    return () => {
      stopUpdater();
      window.removeEventListener("yoxium-media-action", mediaHandler);
    };
  }, []);

  if (isMini) {
    return (
      <HashRouter>
        <Routes>
          <Route path="/mini-player" element={<MiniPlayer />} />
        </Routes>
      </HashRouter>
    );
  }

  return (
    <HashRouter>
      {intro !== "done" && (
        <div className="fixed inset-0 z-[200] grid place-items-center bg-black transition-opacity duration-500" aria-hidden>
          <div className="flex flex-col items-center gap-5 px-6 text-center">
            {!isMobile && intro === "logo" && <img aria-hidden src={yoxiumLogo} className="h-20 w-20 object-contain animate-[intro-heart_1100ms_cubic-bezier(.2,.8,.2,1)_both]" />}
            {!isMobile && intro === "wordmark" && <span className="font-syncopate text-3xl font-bold uppercase tracking-[0.28em] text-white animate-[intro-rise_950ms_ease-out_both]">YOXIUM</span>}
            {intro === "greeting" && <span className="font-syncopate text-lg font-bold uppercase tracking-wider text-white animate-[intro-rise_950ms_ease-out_both]">{t("common.welcome", "Welcome")}, {account?.displayName || account?.username || t("common.friend", "friend")}</span>}
          </div>
        </div>
      )}
      <CommunityLinks />
      <div
        className={cn(
          "relative flex h-full flex-col overflow-hidden bg-bg font-sans text-text-1",
          bgStyle === "glass" && "theme-glass",
        )}
        style={{
          ...(bgStyle === "glass"
            ? ({
                "--glass-opacity": String(glassOpacity),
                "--glass-opacity-2": String(Math.min(1, glassOpacity + 0.15)),
                "--glass-opacity-3": String(Math.min(1, glassOpacity + 0.25)),
                "--glass-blur": `${glassBlur}px`,
                "--glass-filter": glassBlur > 0 ? `blur(${glassBlur}px)` : "none",
              } as React.CSSProperties)
            : {}),
        }}
      >
        <GlassScene>
          <CustomBackdrop />
          <DynamicArtworkBackdrop />
          <RainBackdrop />
          <Visualizer />
          <GlowBackdrop />
        </GlassScene>
        <TitleBar />
        <UpdateBanner />
        {missingDeps && missingDeps.length > 0 && <DepsBanner missing={missingDeps} />}
        <div className={cn("relative flex min-h-0 min-w-0 flex-1", isMobile || playerPosition === "bottom" || playerPosition === "floating" ? "flex-col" : playerPosition === "top" ? "flex-col-reverse" : playerPosition === "left" ? "flex-row-reverse" : "flex-row")}>
        <div
          className={cn(
            "relative z-10 flex min-h-0 min-w-0 flex-1",
            !isMobile && sidebarPosition === "right" && "flex-row-reverse",
            !isMobile && sidebarPosition === "top" && "flex-col",
            !isMobile && sidebarPosition === "bottom" && "flex-col-reverse",
          )}
        >
          {!isMobile && <Sidebar />}
          <main
            className={cn("min-w-0 flex-1 overflow-y-auto", isMobile && "pb-[calc(158px+env(safe-area-inset-bottom,0px))]")}
            style={{
              isolation: "isolate",
              transform: "translateZ(0)",
              contain: "layout style",
            }}
          >
            <ErrorBoundary>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/stations" element={<Stations />} />
                <Route path="/stations/genre/:genre" element={<GenreStationRoute />} />
                <Route path="/search" element={<Search />} />
                <Route path="/liked" element={<Liked />} />
                <Route path="/liked/:provider" element={<Liked />} />
                <Route path="/playlists" element={<PlaylistsPage />} />
                <Route path="/playlists/:provider" element={<PlaylistsPage />} />
                <Route path="/playlists/import" element={<SharedPlaylistImport />} />
                <Route path="/shared/:id" element={<SharedPlaylist />} />
                <Route path="/local" element={<LocalMusicPage />} />
                <Route path="/artist/:provider/:id" element={<ArtistPage />} />
                <Route path="/playlist/:provider/:id" element={<PlaylistPage />} />
                <Route path="/albums/new" element={<NewAlbumPage />} />
                <Route path="/album/:id" element={<AlbumPage />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/stats" element={<Stats />} />
              </Routes>
            </ErrorBoundary>
          </main>
        </div>
        {isMobile ? (
          <>
            <MobilePlayerBar />
            <LiquidGlassBottomNav />
          </>
        ) : (
          <PlayerBar />
        )}
        </div>
        <ZenMode />
        <QueueDrawer />
        <EqualizerModal />
        <FontModal />
        <ShortcutsDialog />
        <ContextMenu />
        <CoverModal />
        <LocalTrackEditor />
        <Toast />
        <UpdateDialog />

        {isDragging && (
          <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center dialog-backdrop">
            <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-accent dialog-surface p-8 shadow-2xl">
              <Upload size={36} className="animate-pulse text-accent" />
              <p className="text-base font-bold text-text-1">{t("settings.bgDropAnywhere")}</p>
              <p className="text-xs text-text-3">{t("settings.bgFormats")}</p>
            </div>
          </div>
        )}
      </div>
    </HashRouter>
  );
}

function GenreStationRoute() { const { genre = "all-music" } = useParams(); return <GenreStation genre={genre} />; }
