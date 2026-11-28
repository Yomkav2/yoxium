import { PlayerPositionSettings, ZenAppearanceSettings } from "../components/PlaybackAppearanceSettings";
import { WaveStationSettings } from "../components/WaveStationSettings";
import { useHomeEditor } from "../lib/homeWidgets";
import { useNavigate } from "react-router";
import { useStations } from "../lib/stations";
import { ArrowLeftRight, Bug, Check, CloudRain, Copy, ExternalLink, AudioWaveform, FolderDown, FolderOpen, Globe, Heart, Image as ImageIcon, Info, Keyboard, KeyRound, Leaf, Loader2, Palette, RefreshCw, RotateCcw, Snowflake, Sparkles, Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useConfig } from "../lib/config";
import { useIsMobile } from "../lib/useIsMobile";
import { RobloxSettings } from "../components/RobloxSettings";
import { OpenCodeSwitch } from "../components/OpenCodeSwitch";
import { inTauri, ipc } from "../lib/ipc";
import { useDeezer, useLibrary, useSoundCloud, useSpotify, useVk, useYandex, useYtMusic } from "../lib/library";
import { useLikes } from "../lib/likes";
import { useToast } from "../lib/albums";
import { useYoxiumAuth } from "../lib/yoxiumAuth";
import { useEqualizerModal } from "../lib/equalizerModal";
import { useFontModal } from "../lib/fontModal";
import { useShortcutsDialog } from "../lib/shortcutsDialog";
import { SETTINGS_CATEGORIES, useSettingsTab } from "../lib/settingsTab";
import { applyEqualizerSettings } from "../lib/player";
import { useUpdater } from "../lib/updater";
import type { SoundCloudUser, SpotifyUser, ZenLayout } from "../lib/types";
import { cn } from "../lib/format";
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  DEFAULT_WAVE_CUSTOM_COLORS,
  WAVE_PRESET_IDS,
  applyAccentColor,
  getWavePalette,
} from "../lib/theme";
import rpcIcon from "../assets/rpc_icon.jpg";
import fluffyGitIcon from "../assets/fluffygit.png";
import yandexLogo from "../assets/yandex-music.webp";
import scLogo from "../assets/soundcloud-logo-icon.webp";
import glmLogo from "../assets/glm-logo.webp";
import geminiLogo from "../assets/gemini-logo.webp";

export const YANDEX_AUTHORIZE_URL =
  "https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d";

type AuthPhase = "idle" | "waiting" | "ok" | "error";

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-3 px-1">
        <h3 className="shrink-0 font-syncopate uppercase tracking-wider text-xs font-bold text-white">{title}</h3>
        <div aria-hidden className="h-px min-w-0 flex-1 bg-white/10" />
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-xl glass-surface bg-surface-1 p-4 raised", className)}>{children}</div>;
}

function ZenLayoutOption({
  value,
  label,
  current,
  onPick,
}: {
  value: ZenLayout;
  label: string;
  current: ZenLayout;
  onPick: (v: ZenLayout) => void;
}) {
  const active = current === value;
  return (
    <button
      onClick={() => onPick(value)}
      className={cn(
        "h-9 rounded-lg px-4 text-[13px] font-medium raised transition-colors",
        active
          ? "bg-text-1 text-black"
          : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
      )}
    >
      {label}
    </button>
  );
}

function DiscordIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className ?? "text-[#5865F2]"}
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function YoxiumAccountCard() {
  const { t } = useTranslation();
  const { user, loggingIn, startLogin, logout } = useYoxiumAuth();

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {user?.avatar ? (
            <img
              src={user.avatar}
              alt={user.displayName}
              className="h-11 w-11 shrink-0 rounded-xl object-cover border border-white/10"
            />
          ) : (
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2 border border-white/10 text-white">
              <DiscordIcon size={22} />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-text-1">
                {user ? user.displayName : t("settings.yoxiAccount")}
              </p>
              {user?.hasPremium && (
                <span className="relative overflow-hidden rounded px-2 py-0.5 text-[9px] font-bold font-syncopate uppercase tracking-wider text-white bg-gradient-to-b from-[#b81d1d] to-[#7f1111] border border-red-500/30 after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-[35%] after:bg-gradient-to-b after:from-white/35 after:to-transparent">
                  PREMIUM
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[13px] text-text-2">
              {user
                ? `@${user.username} • ${user.hasPremium ? t("settings.yoxiPremiumActive") : t("settings.yoxiFreeTier")}`
                : t("settings.yoxiConnectSubtitle")}
            </p>
          </div>
        </div>

        {user && (
          <button
            onClick={() => void logout()}
            className="h-9 shrink-0 rounded-lg bg-surface-2 px-4 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1"
          >
            {t("settings.disconnect")}
          </button>
        )}
      </div>

      {!user ? (
        <button
          onClick={() => void startLogin()}
          disabled={loggingIn}
          className="relative flex h-10 w-fit items-center gap-2 overflow-hidden rounded-lg px-5 text-sm font-semibold text-white bg-gradient-to-b from-[#5865F2] to-[#404EED] hover:from-[#6975F3] hover:to-[#4752C4] border border-[#5865F2]/40 transition-all duration-200 active:scale-95 after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-[35%] after:bg-gradient-to-b after:from-white/30 after:to-transparent disabled:opacity-50 raised"
        >
          {loggingIn ? <Loader2 size={15} className="spinner" /> : <DiscordIcon size={16} />}
          {loggingIn ? t("settings.yoxiLoggingIn") : t("settings.yoxiLoginDiscord")}
        </button>
      ) : (
        !user.hasPremium && (
          <div className="flex items-center justify-between rounded-xl border border-white/5 bg-surface-2/40 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src="https://habrastorage.org/getpro/moikrug/uploads/company/100/005/463/9/logo/big_bc58bd8552167b1ad45b6ced262680dd.jpg"
                alt="FunPay"
                className="h-5 w-5 shrink-0 rounded-md object-cover"
              />
              <span className="text-[13px] font-medium text-text-2 truncate">
                {t("settings.yoxiGetPremium")}
              </span>
            </div>
            <button
              onClick={() => void openUrl("https://funpay.com/users/17953379/").catch(() => {})}
              className="flex items-center gap-1.5 text-[12px] font-semibold text-accent hover:text-accent-strong transition-colors shrink-0"
            >
              <span>FunPay</span>
              <ExternalLink size={12} />
            </button>
          </div>
        )
      )}
    </Card>
  );
}

function YandexCard() {
  const { t } = useTranslation();
  const { status, login, logout, refresh } = useYandex();
  const [code, setCode] = useState<string | null>(null);
  const [verifyUrl, setVerifyUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<AuthPhase>("idle");
  const [authError, setAuthError] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [manualFailed, setManualFailed] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const copyCode = () => {
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }).catch(() => {});
  };

  useEffect(() => {
    if (!inTauri) return;
    let unlisten: (() => void) | null = null;
    void import("@tauri-apps/api/event")
      .then(({ listen }) =>
        listen<{ ok: boolean; error?: string | null }>("yandex-auth", (e) => {
          if (e.payload.ok) {
            setPhase("ok");
            setCode(null);
            void refresh();
            void useLibrary.getState().load(true);
            void useLikes.getState().load();
            setTimeout(() => setPhase("idle"), 3000);
          } else if (e.payload.error !== "cancelled") {
            setPhase("error");
            setAuthError(e.payload.error ?? "error");
          }
        }),
      )
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, [refresh]);

  const startDeviceAuth = async () => {
    setPhase("waiting");
    setAuthError(null);
    try {
      const dc = await ipc<{ userCode: string; verificationUrl: string }>("yandex_device_start");
      setCode(dc.userCode);
      setVerifyUrl(dc.verificationUrl);
    } catch (err) {
      setPhase("error");
      setAuthError(String(err));
    }
  };

  const cancelDeviceAuth = () => {
    void ipc("yandex_device_cancel").catch(() => {});
    setCode(null);
    setPhase("idle");
  };

  const manualConnect = async () => {
    if (!token.trim()) return;
    setManualBusy(true);
    setManualFailed(false);
    try {
      await login(token);
      setToken("");
      void useLibrary.getState().load(true);
    } catch {
      setManualFailed(true);
    } finally {
      setManualBusy(false);
    }
  };

  if (status) {
    return (
      <Card>
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={yandexLogo}
              alt="Yandex Music"
              draggable={false}
              className="h-10 w-10 shrink-0 rounded-lg bg-surface-2 object-contain p-1.5"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-1">{t("settings.yandexAccount")}</p>
              <p className="mt-0.5 truncate text-[13px] text-text-2">
                {t("settings.connectedAs", { name: status.login })}
              </p>
            </div>
          </div>
          <button
            onClick={() => void logout()}
            className="h-9 shrink-0 rounded-lg bg-surface-2 px-4 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1"
          >
            {t("settings.disconnect")}
          </button>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex items-center gap-3">
        <img
          src={yandexLogo}
          alt="Yandex Music"
          draggable={false}
          className="h-10 w-10 shrink-0 rounded-lg bg-surface-2 object-contain p-1.5"
        />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text-1">{t("settings.yandexAccount")}</p>
          <p className="mt-0.5 text-[13px] text-text-2">{t("settings.notConnected")}</p>
        </div>
      </div>

      {phase !== "waiting" ? (
        <button
          onClick={() => void startDeviceAuth()}
          className="mt-4 flex h-10 w-fit items-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-white raised transition-colors hover:bg-accent-strong"
        >
          <KeyRound size={15} />
          {t("settings.deviceConnect")}
        </button>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg bg-surface-2/70 p-4">
            <div className="flex flex-col">
              <span className="text-[11px] uppercase tracking-wider text-text-3">
                {t("settings.yourCode")}
              </span>
              <div className="flex items-center gap-2">
                <span className="font-display text-2xl font-bold tracking-[0.3em] text-text-1 select-all cursor-text">
                  {code ?? "…"}
                </span>
                {code && (
                  <button
                    type="button"
                    onClick={copyCode}
                    title={copiedCode ? "Copied!" : "Copy code"}
                    className="grid h-8 w-8 place-items-center rounded-lg text-text-2 hover:bg-surface-3 hover:text-text-1 transition-colors"
                  >
                    {copiedCode ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
                  </button>
                )}
              </div>
            </div>
            {verifyUrl && (
              <button
                onClick={() => void openUrl(verifyUrl).catch(() => {})}
                className="flex h-9 items-center justify-center gap-2 rounded-lg bg-text-1 px-4 text-[13px] font-semibold text-black raised transition-transform hover:scale-[1.03]"
              >
                <ExternalLink size={14} />
                {t("settings.openYandex")}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-text-2">
            <Loader2 size={14} className="spinner" />
            <span className="min-w-0 break-words">{t("settings.waitingConfirm", { code: code ?? "" })}</span>
            <button
              onClick={cancelDeviceAuth}
              className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1"
            >
              <X size={13} />
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}

      {phase === "ok" && (
        <p className="mt-2 text-[13px] text-emerald-400">{t("settings.connected")}</p>
      )}
      {phase === "error" && (
        <p className="mt-2 text-[13px] text-accent-strong">
          {t("common.error")} {authError ? `(${authError})` : ""}
        </p>
      )}

      <details className="group mt-3 rounded-lg bg-surface-2/60 px-3.5 py-2.5">
        <summary className="cursor-pointer list-none text-[13px] font-medium text-text-2 transition-colors hover:text-text-1">
          {t("settings.manualToken")}
        </summary>
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="flex gap-2">
            <input
              type="password"
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setManualFailed(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void manualConnect();
              }}
              placeholder={t("settings.tokenPlaceholder")}
              spellCheck={false}
              className={cn(
                "h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised",
                "placeholder:text-text-3 focus:ring-1 focus:ring-white/15",
                manualFailed && "ring-1 ring-accent",
              )}
            />
            <button
              onClick={() => void manualConnect()}
              disabled={manualBusy || !token.trim()}
              className="h-10 shrink-0 rounded-lg bg-surface-3 px-5 text-sm font-semibold text-text-1 raised transition-colors hover:bg-elevated disabled:cursor-default disabled:text-text-3"
            >
              {t("settings.connect")}
            </button>
          </div>
          {manualFailed && (
            <p className="text-[13px] text-accent-strong">{t("settings.invalidToken")}</p>
          )}
          <p className="text-[12px] text-text-3">
            {t("settings.manualLink")}{" "}
            <code className="select-text break-all text-text-2">{YANDEX_AUTHORIZE_URL}</code>
          </p>
        </div>
      </details>
    </Card>
  );
}

function SoundCloudCard() {
  const { t } = useTranslation();
  const { user, checked, connectToken, logout, refresh } = useSoundCloud();
  const toast = useToast((s) => s.show);
  const [tokenInput, setTokenInput] = useState("");
  const [tokenBusy, setTokenBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [tokenFailed, setTokenFailed] = useState(false);

  const doConnectToken = async () => {
    if (!tokenInput.trim()) return;
    setTokenBusy(true);
    setTokenFailed(false);
    try {
      await connectToken(tokenInput.trim());
      setTokenInput("");
    } catch {
      setTokenFailed(true);
    } finally {
      setTokenBusy(false);
    }
  };

  // Opens a webview on soundcloud.com and polls for the captured token.
  const doBrowserLogin = async () => {
    setBrowserBusy(true);
    try {
      await ipc("soundcloud_oauth_start");
      const started = Date.now();
      // Poll for up to 3 minutes while the user logs in.
      while (Date.now() - started < 180_000) {
        await new Promise((r) => setTimeout(r, 900));
        const result = await ipc<SoundCloudUser | null>("soundcloud_oauth_poll").catch((error: unknown) => {
          if (String(error).includes("window_closed")) throw error;
          return null;
        });
        if (result) {
          // Token was validated and stored by soundcloud_oauth_poll.
          await refresh();
          void useLibrary.getState().load(true);
          void useLikes.getState().load();
          setBrowserBusy(false);
          return;
        }
      }
      toast(t("settings.scBrowserTimeout"));
    } catch {
      toast(t("settings.scBrowserError"));
    } finally {
      setBrowserBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={scLogo}
            alt="SoundCloud"
            draggable={false}
            className="h-10 w-10 shrink-0 rounded-lg bg-surface-2 object-contain p-1.5"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-1">SoundCloud</p>
            {checked && user ? (
              <p className="mt-0.5 truncate text-[13px] text-text-2">
                {t("settings.connectedAs", { name: user.username })}
              </p>
            ) : (
              <p className="mt-0.5 text-[13px] text-text-2">{t("settings.scConnectHint")}</p>
            )}
          </div>
        </div>
        {checked && user && (
          <button
            onClick={() => void logout()}
            className="h-9 shrink-0 rounded-lg bg-surface-2 px-4 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1"
          >
            {t("settings.disconnect")}
          </button>
        )}
      </div>

      {!(checked && user) && (
        <>
          {/* Browser login: webview captures the OAuth token automatically */}
          <button
            onClick={() => void doBrowserLogin()}
            disabled={browserBusy}
            className={cn(
              "flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold raised transition-colors",
              "bg-[#ff5500] text-white hover:bg-[#ff6a1f] disabled:cursor-default disabled:opacity-50",
            )}
          >
            {browserBusy ? <Loader2 size={15} className="animate-spin" /> : <Globe size={15} />}
            {browserBusy ? t("settings.scBrowserWaiting") : t("settings.scBrowserLogin")}
          </button>

          {/* Manual token / cookie paste */}
          <details className="group">
            <summary className="cursor-pointer list-none text-[13px] font-medium text-text-2 transition-colors hover:text-text-1">
              {t("settings.scManualToken")}
            </summary>
            <div className="mt-3 flex flex-col gap-2.5">
              <p className="text-[12px] leading-relaxed text-text-3">{t("settings.scTokenHint")}</p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    setTokenFailed(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void doConnectToken();
                  }}
                  placeholder={t("settings.scTokenPlaceholder")}
                  spellCheck={false}
                  className={cn(
                    "h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised",
                    "placeholder:text-text-3 focus:ring-1 focus:ring-white/15",
                    tokenFailed && "ring-1 ring-accent",
                  )}
                />
                <button
                  onClick={() => void doConnectToken()}
                  disabled={tokenBusy || !tokenInput.trim()}
                  className="h-10 shrink-0 rounded-lg bg-surface-3 px-5 text-sm font-semibold text-text-1 raised transition-colors hover:bg-elevated disabled:cursor-default disabled:text-text-3"
                >
                  {tokenBusy ? <Loader2 size={15} className="animate-spin" /> : t("settings.connect")}
                </button>
              </div>
            </div>
          </details>
        </>
      )}

    </Card>
  );
}

function SpotifyCard() {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);
  const { user, checked, login, logout, refresh } = useSpotify();
  const [tokenInput, setTokenInput] = useState("");
  const [tokenBusy, setTokenBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [tokenFailed, setTokenFailed] = useState(false);

  const doBrowserLogin = async () => {
    setBrowserBusy(true);
    try {
      await ipc("spotify_oauth_start");
      const started = Date.now();
      while (Date.now() - started < 180_000) {
        await new Promise((r) => setTimeout(r, 900));
        try {
          const result = await ipc<SpotifyUser | null>("spotify_oauth_poll");
          if (result) {
            await refresh();
            void useLibrary.getState().load(true);
            void useLikes.getState().load();
            toast("Spotify connected!");
            setBrowserBusy(false);
            return;
          }
        } catch (err) {
          if (String(err).includes("window_closed")) {
            setBrowserBusy(false);
            return;
          }
        }
      }
      toast("Spotify login timed out");
    } catch {
      toast("Spotify login error");
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleConnectToken = async () => {
    const val = tokenInput.trim();
    if (!val) return;
    setTokenBusy(true);
    setTokenFailed(false);
    try {
      await login(val);
      setTokenInput("");
      void useLibrary.getState().load(true);
      void useLikes.getState().load();
      toast("Spotify connected!");
    } catch {
      setTokenFailed(true);
      toast("Failed to connect Spotify account");
    } finally {
      setTokenBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#1db954] text-black">
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-6 w-6">
                <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.495 17.297c-.216.353-.674.466-1.027.25-2.815-1.72-6.358-2.109-10.533-1.155-.403.092-.803-.16-.895-.563-.092-.403.16-.803.563-.895 4.571-1.045 8.492-.596 11.642 1.336.353.216.466.674.25 1.027zm1.464-3.256c-.272.442-.85.582-1.292.31-3.222-1.98-8.134-2.553-11.944-1.396-.498.151-1.027-.134-1.178-.632-.151-.498.134-1.027.632-1.178 4.356-1.322 9.774-.682 13.472 1.594.442.272.582.85.31 1.292zm.126-3.41c-3.864-2.294-10.24-2.506-13.93-1.385-.593.18-1.222-.16-1.402-.753-.18-.593.16-1.222.753-1.402 4.238-1.286 11.284-1.038 15.728 1.599.533.316.708 1.011.392 1.544-.316.533-1.011.708-1.541.397z" />
              </svg>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-1">Spotify</p>
            {checked && user ? (
              <p className="mt-0.5 truncate text-[13px] text-text-2">
                {t("settings.connectedAs", { name: user.displayName })}
              </p>
            ) : (
              <p className="mt-0.5 text-[13px] text-text-2">{t("settings.spConnectSubtitle")}</p>
            )}
          </div>
        </div>
        {checked && user && (
          <button
            onClick={() => void logout()}
            className="h-9 shrink-0 rounded-lg bg-surface-2 px-4 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1"
          >
            {t("settings.disconnect")}
          </button>
        )}
      </div>

      {!(checked && user) && (
        <>
          <button
            onClick={() => void doBrowserLogin()}
            disabled={browserBusy}
            className={cn(
              "flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold raised transition-colors",
              "bg-[#1db954] text-black hover:bg-[#1ed760] disabled:cursor-default disabled:opacity-50",
            )}
          >
            {browserBusy ? <Loader2 size={15} className="animate-spin" /> : <Globe size={15} />}
            {browserBusy ? t("settings.spBrowserWaiting") : t("settings.spBrowserLogin")}
          </button>

          <details className="group">
            <summary className="cursor-pointer list-none text-[13px] font-medium text-text-2 transition-colors hover:text-text-1">
              {t("settings.spManualToken")}
            </summary>
            <div className="mt-3 flex flex-col gap-2.5">
              <p className="text-[12px] leading-relaxed text-text-3">{t("settings.spTokenHint")}</p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    setTokenFailed(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleConnectToken();
                  }}
                  placeholder={t("settings.tokenPlaceholder")}
                  spellCheck={false}
                  className={cn(
                    "h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised",
                    "placeholder:text-text-3 focus:ring-1 focus:ring-white/15",
                    tokenFailed && "ring-1 ring-accent",
                  )}
                />
                <button
                  onClick={() => void handleConnectToken()}
                  disabled={tokenBusy || !tokenInput.trim()}
                  className="h-10 shrink-0 rounded-lg bg-surface-3 px-5 text-sm font-semibold text-text-1 raised transition-colors hover:bg-elevated disabled:cursor-default disabled:text-text-3"
                >
                  {tokenBusy ? <Loader2 size={15} className="animate-spin" /> : t("settings.connect")}
                </button>
              </div>
              {tokenFailed && (
                <p className="text-[13px] text-accent-strong">{t("settings.invalidToken")}</p>
              )}
            </div>
          </details>
        </>
      )}
    </Card>
  );
}

function DeezerCard() {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);
  const { user, checked, login, logout, refresh } = useDeezer();
  const [arlInput, setArlInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const doBrowserLogin = async () => {
    setBrowserBusy(true);
    try {
      await ipc("deezer_oauth_start");
      const started = Date.now();
      while (Date.now() - started < 180_000) {
        await new Promise((r) => setTimeout(r, 900));
        const result = await ipc<{ name: string } | null>("deezer_oauth_poll").catch((error: unknown) => {
          if (String(error).includes("window_closed")) throw error;
          return null;
        });
        if (result) {
          await refresh();
          void useLibrary.getState().load(true);
          void useLikes.getState().load();
          setBrowserBusy(false);
          toast(t("settings.deezerConnected", "Deezer подключён!"));
          return;
        }
      }
      toast(t("settings.authTimeout", "Время ожидания входа истекло"));
    } catch {
      toast(t("settings.authError", "Окно входа было закрыто"));
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleConnect = async () => {
    const val = arlInput.trim();
    if (!val) return;
    setBusy(true);
    setFailed(false);
    try {
      await login(val);
      setArlInput("");
      void useLikes.getState().load();
      toast(t("settings.deezerConnected", "Deezer connected!"));
    } catch {
      setFailed(true);
      toast(t("settings.deezerFailed", "Failed to connect Deezer account"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {user?.picture ? (
            <img
              src={user.picture}
              alt={user.name}
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#a238ff] text-white">
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
                <path d="M0 16.48h3.91V21H0v-4.52zm5.03 0h3.91V21H5.03v-4.52zm5.03 0h3.91V21h-3.91v-4.52zm5.03-5.26h3.91V21H15.1v-9.78zm5.03-5.26h3.91V21h-3.91V5.96zM10.06 11.22h3.91v4.22h-3.91v-4.22zm-5.03 0h3.91v4.22H5.03v-4.22zM15.1 5.96h3.91v4.22H15.1V5.96z" />
              </svg>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-1">Deezer</p>
            {checked && user ? (
              <p className="mt-0.5 truncate text-[13px] text-text-2">
                {t("settings.connectedAs", { name: user.name })}
              </p>
            ) : (
              <p className="mt-0.5 text-[13px] text-text-2">
                {t("settings.deezerSubtitle", "Connect for personal playlists, favorites & HiFi audio")}
              </p>
            )}
          </div>
        </div>
        {checked && user && (
          <button
            onClick={() => void logout().then(() => toast(t("settings.disconnected", "Disconnected")))}
            className="h-9 shrink-0 rounded-lg bg-surface-2 px-4 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1"
          >
            {t("settings.disconnect")}
          </button>
        )}
      </div>

      {!(checked && user) && (
        <>
          <button
            onClick={() => void doBrowserLogin()}
            disabled={browserBusy}
            className={cn(
              "flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold raised transition-colors",
              "bg-[#a238ff] text-white hover:bg-[#b04dff] disabled:cursor-default disabled:opacity-50"
            )}
          >
            {browserBusy ? <Loader2 size={15} className="animate-spin" /> : <Globe size={15} />}
            {browserBusy ? t("settings.browserWaiting", "Ожидание входа…") : t("settings.browserLogin", "Войти через браузер")}
          </button>

          <details className="group pt-1">
            <summary className="cursor-pointer list-none text-[12px] font-medium text-text-3 transition-colors hover:text-text-2">
              {t("settings.manualInput", "Ввести ARL вручную")}
            </summary>
            <div className="mt-2.5 flex flex-col gap-2">
              <p className="text-[12px] leading-relaxed text-text-3">
                {t(
                  "settings.deezerArlHint",
                  "Enter your Deezer 'arl' cookie from browser DevTools (Application -> Cookies -> deezer.com -> arl)."
                )}
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={arlInput}
                  onChange={(e) => {
                    setArlInput(e.target.value);
                    setFailed(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleConnect();
                  }}
                  placeholder="ARL cookie (192 hex characters)..."
                  spellCheck={false}
                  className={cn(
                    "h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised",
                    "placeholder:text-text-3 focus:ring-1 focus:ring-white/15",
                    failed && "ring-1 ring-accent"
                  )}
                />
                <button
                  onClick={() => void handleConnect()}
                  disabled={busy || !arlInput.trim()}
                  className="h-10 shrink-0 rounded-lg bg-surface-3 px-5 text-sm font-semibold text-text-1 raised transition-colors hover:bg-elevated disabled:cursor-default disabled:text-text-3"
                >
                  {busy ? <Loader2 size={15} className="animate-spin" /> : t("settings.connect")}
                </button>
              </div>
              {failed && (
                <p className="text-[13px] text-accent-strong">{t("settings.invalidToken")}</p>
              )}
            </div>
          </details>
        </>
      )}
    </Card>
  );
}

function VkCard() {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);
  const { user, checked, login, logout, refresh } = useVk();
  const [tokenInput, setTokenInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const doBrowserLogin = async () => {
    setBrowserBusy(true);
    try {
      await ipc("vk_oauth_start");
      const started = Date.now();
      while (Date.now() - started < 180_000) {
        await new Promise((r) => setTimeout(r, 800));
        const result = await ipc<{ name: string } | null>("vk_oauth_poll").catch((error: unknown) => {
          if (String(error).includes("window_closed")) throw error;
          return null;
        });
        if (result) {
          await refresh();
          void useLibrary.getState().load(true);
          void useLikes.getState().load();
          setBrowserBusy(false);
          toast(t("settings.vkConnected", "VK Музыка подключена!"));
          return;
        }
      }
      toast(t("settings.authTimeout", "Время ожидания входа истекло"));
    } catch {
      toast(t("settings.authError", "Окно входа было закрыто"));
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleConnect = async () => {
    const val = tokenInput.trim();
    if (!val) return;
    setBusy(true);
    setFailed(false);
    try {
      await login(val);
      setTokenInput("");
      void useLikes.getState().load();
      toast(t("settings.vkConnected", "VK Music connected!"));
    } catch {
      setFailed(true);
      toast(t("settings.vkFailed", "Failed to connect VK Music account"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {user?.photo ? (
            <img
              src={user.photo}
              alt={user.name}
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#0077ff] text-white">
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
                <path d="M13.162 18.994c.609 0 .858-.406.851-.915-.072-1.785.748-2.531 1.637-2.531.815 0 1.258.463 1.834 1.139.773.914 1.488 2.062 2.766 2.253.251.037.49.054.721.054h2.155c.783 0 1.259-.441 1.051-1.229-.395-1.503-2.185-3.344-3.056-4.225-.436-.441-.497-.665-.018-1.325.074-.102 1.542-2.156 1.83-3.484.148-.686-.145-1.127-.887-1.127h-2.222c-.595 0-.853.303-1.011.666-.271.624-1.554 3.336-2.19 4.103-.314.378-.49.529-.728.529-.187 0-.361-.137-.361-.645V8.125c0-.662-.187-.961-.715-.961H11.23c-.416 0-.666.309-.666.602 0 .626.936.771 1.032 2.534v3.136c0 .686-.124.811-.397.811-.728 0-2.5-2.651-3.551-5.69-.247-.714-.495-.992-1.164-.992H4.278c-.704 0-.845.331-.845.693 0 .649.832 3.864 3.872 8.121 2.025 2.842 4.872 4.385 7.457 4.385z" />
              </svg>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-1">VK Музыка</p>
            {checked && user ? (
              <p className="mt-0.5 truncate text-[13px] text-text-2">
                {t("settings.connectedAs", { name: user.name })}
              </p>
            ) : (
              <p className="mt-0.5 text-[13px] text-text-2">
                {t("settings.vkSubtitle", "Connect your VK account for access to your music and playlists")}
              </p>
            )}
          </div>
        </div>
        {checked && user && (
          <button
            onClick={() => void logout().then(() => toast(t("settings.disconnected", "Disconnected")))}
            className="h-9 shrink-0 rounded-lg bg-surface-2 px-4 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1"
          >
            {t("settings.disconnect")}
          </button>
        )}
      </div>

      {!(checked && user) && (
        <>
          <button
            onClick={() => void doBrowserLogin()}
            disabled={browserBusy}
            className={cn(
              "flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold raised transition-colors",
              "bg-[#0077ff] text-white hover:bg-[#1a85ff] disabled:cursor-default disabled:opacity-50"
            )}
          >
            {browserBusy ? <Loader2 size={15} className="animate-spin" /> : <Globe size={15} />}
            {browserBusy ? t("settings.browserWaiting", "Ожидание входа…") : t("settings.browserLogin", "Войти через браузер")}
          </button>

          <details className="group pt-1">
            <summary className="cursor-pointer list-none text-[12px] font-medium text-text-3 transition-colors hover:text-text-2">
              {t("settings.manualInput", "Ввести токен вручную")}
            </summary>
            <div className="mt-2.5 flex flex-col gap-2">
              <p className="text-[12px] leading-relaxed text-text-3">
                {t(
                  "settings.vkTokenHint",
                  "Enter your Kate Mobile or VK user access token with audio scope (vk1.a...)."
                )}
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    setFailed(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleConnect();
                  }}
                  placeholder="vk1.a.xxxx..."
                  spellCheck={false}
                  className={cn(
                    "h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised",
                    "placeholder:text-text-3 focus:ring-1 focus:ring-white/15",
                    failed && "ring-1 ring-accent"
                  )}
                />
                <button
                  onClick={() => void handleConnect()}
                  disabled={busy || !tokenInput.trim()}
                  className="h-10 shrink-0 rounded-lg bg-surface-3 px-5 text-sm font-semibold text-text-1 raised transition-colors hover:bg-elevated disabled:cursor-default disabled:text-text-3"
                >
                  {busy ? <Loader2 size={15} className="animate-spin" /> : t("settings.connect")}
                </button>
              </div>
              {failed && (
                <p className="text-[13px] text-accent-strong">{t("settings.invalidToken")}</p>
              )}
            </div>
          </details>
        </>
      )}
    </Card>
  );
}

function YouTubeMusicCard() {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);
  const { connected, checked, setCookie, logout, refresh } = useYtMusic();
  const [cookieInput, setCookieInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const doBrowserLogin = async () => {
    setBrowserBusy(true);
    try {
      await ipc("ytmusic_oauth_start");
      const started = Date.now();
      while (Date.now() - started < 180_000) {
        await new Promise((r) => setTimeout(r, 1000));
        const result = await ipc<boolean | null>("ytmusic_oauth_poll").catch((error: unknown) => {
          if (String(error).includes("window_closed")) throw error;
          return null;
        });
        if (result) {
          await refresh();
          void useLibrary.getState().load(true);
          void useLikes.getState().load();
          setBrowserBusy(false);
          toast(t("settings.ytmConnected", "YouTube Music подключен!"));
          return;
        }
      }
      toast(t("settings.authTimeout", "Время ожидания входа истекло"));
    } catch {
      toast(t("settings.authError", "Окно входа было закрыто"));
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleSaveCookie = async () => {
    const val = cookieInput.trim();
    if (!val) return;
    setBusy(true);
    try {
      await setCookie(val);
      setCookieInput("");
      void useLikes.getState().load();
      toast(t("settings.ytmCookieSaved", "YouTube Music cookie saved!"));
    } catch {
      toast(t("settings.ytmCookieError", "Failed to save cookie"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#ff0000] text-white">
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
              <path d="M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm-2.4-10.656v7.104l6-3.552-6-3.552z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-1">YouTube Music</p>
            <p className="mt-0.5 text-[13px] text-text-2">
              {checked && connected
                ? t("settings.ytmConnected", "Connected with personalized account cookie")
                : t("settings.ytmAnonymous", "Active (Searching, Playback & Home recommendations available without account)")}
            </p>
          </div>
        </div>
        {checked && connected && (
          <button
            onClick={() => void logout().then(() => toast(t("settings.disconnected", "Cookie cleared")))}
            className="h-9 shrink-0 rounded-lg bg-surface-2 px-4 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1"
          >
            {t("settings.disconnect")}
          </button>
        )}
      </div>

      {!(checked && connected) && (
        <>
          <button
            onClick={() => void doBrowserLogin()}
            disabled={browserBusy}
            className={cn(
              "flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold raised transition-colors",
              "bg-[#ff0000] text-white hover:bg-[#e60000] disabled:cursor-default disabled:opacity-50"
            )}
          >
            {browserBusy ? <Loader2 size={15} className="animate-spin" /> : <Globe size={15} />}
            {browserBusy ? t("settings.browserWaiting", "Ожидание входа…") : t("settings.browserLogin", "Войти через браузер")}
          </button>

          <details className="group pt-1">
            <summary className="cursor-pointer list-none text-[12px] font-medium text-text-3 transition-colors hover:text-text-2">
              {t("settings.manualInput", "Ввести Cookie вручную")}
            </summary>
            <div className="mt-2.5 flex flex-col gap-2">
              <p className="text-[12px] leading-relaxed text-text-3">
                {t(
                  "settings.ytmCookieHint",
                  "Optionally paste your music.youtube.com Cookie header (containing SAPISID/LOGIN_INFO) to sync your Liked Music playlist and personal recommendations."
                )}
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={cookieInput}
                  onChange={(e) => setCookieInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveCookie();
                  }}
                  placeholder="SAPISID=...; __Secure-3PAPISID=...;"
                  spellCheck={false}
                  className="h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised placeholder:text-text-3 focus:ring-1 focus:ring-white/15"
                />
                <button
                  onClick={() => void handleSaveCookie()}
                  disabled={busy || !cookieInput.trim()}
                  className="h-10 shrink-0 rounded-lg bg-surface-3 px-5 text-sm font-semibold text-text-1 raised transition-colors hover:bg-elevated disabled:cursor-default disabled:text-text-3"
                >
                  {busy ? <Loader2 size={15} className="animate-spin" /> : t("common.save", "Save")}
                </button>
              </div>
            </div>
          </details>
        </>
      )}
    </Card>
  );
}

function NetworkRoutingCard() {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);
  const { config, update } = useConfig();
  const [proxyInput, setProxyInput] = useState(config.proxyUrl || "");
  const [proxySaved, setProxySaved] = useState(false);

  useEffect(() => {
    setProxyInput(config.proxyUrl || "");
  }, [config.proxyUrl]);

  const handleSaveProxy = () => {
    const val = proxyInput.trim() || null;
    update({ proxyUrl: val });
    setProxySaved(true);
    setTimeout(() => setProxySaved(false), 2000);
    toast(t("settings.proxySaved", "Настройки сохранены (требуется перезапуск приложения для новых соединений)"));
  };

  return (
    <Card className="flex flex-col gap-4">
      {/* Direct Yandex Connection Toggle */}
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-text-1">
            {t("settings.yandexDirect", "Прямое подключение для Яндекс Музыки")}
          </p>
          <p className="mt-0.5 text-[12px] text-text-3 leading-relaxed">
            {t(
              "settings.yandexDirectHint",
              "Подключаться к Яндекс Музыке напрямую в обход системного VPN или прокси (позволяет слушать Яндекс Музыку и зарубежные сервисы одновременно)."
            )}
          </p>
        </div>
        <OpenCodeSwitch
          on={config.yandexDirect === true}
          onChange={(next) => update({ yandexDirect: next })}
        />
      </div>

      <div className="h-px bg-white/5" />

      {/* Proxy Server Input */}
      <div className="flex flex-col gap-2">
        <p className="text-[13px] font-semibold text-text-1">
          {t("settings.proxyUrl", "Прокси-сервер для зарубежных сервисов")}
        </p>
        <p className="text-[12px] text-text-3 leading-relaxed">
          {t(
            "settings.proxyUrlHint",
            "Опциональный HTTP / SOCKS5 прокси для SoundCloud, Deezer, Spotify, YouTube Music. Пример: http://127.0.0.1:10808 или socks5://127.0.0.1:10808"
          )}
        </p>
        <div className="flex gap-2 pt-1">
          <input
            type="text"
            value={proxyInput}
            onChange={(e) => setProxyInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSaveProxy();
            }}
            placeholder="http://127.0.0.1:10808..."
            spellCheck={false}
            className="h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised placeholder:text-text-3 focus:ring-1 focus:ring-white/15"
          />
          <button
            onClick={handleSaveProxy}
            className="h-10 shrink-0 rounded-lg bg-surface-3 px-5 text-sm font-semibold text-text-1 raised transition-colors hover:bg-elevated"
          >
            {proxySaved ? <Check size={15} className="text-emerald-400" /> : t("settings.save", "Сохранить")}
          </button>
        </div>
      </div>
    </Card>
  );
}

function BackgroundCard() {
  const { t } = useTranslation();
  const { config, update } = useConfig();
  const [urlInput, setUrlInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const bgStyle = config.bgStyle ?? "default";
  const customBg = config.customBackground;
  const opacity = config.backgroundOpacity ?? 0.35;
  const blur = config.backgroundBlur ?? 0;
  const glassOpacity = config.glassOpacity ?? 0.4;
  const glassBlur = config.glassBlur ?? 20;
  const dynamicBlur = config.dynamicBlur ?? 40;
  const dynamicOpacity = config.dynamicOpacity ?? 0.55;

  const handleFile = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      update({ customBackground: reader.result as string });
    };
    reader.readAsDataURL(file);
  };

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-2">
          <ImageIcon size={18} className="text-text-2" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text-1">{t("settings.bgStyle")}</p>
          <p className="mt-0.5 text-[13px] text-text-2">{t("settings.bgStyleHint")}</p>
        </div>
      </div>

      {/* Style selector pills */}
      <div className="flex flex-wrap gap-2">
        {(["default", "glass", "dynamic"] as const).map((style) => (
          <button
            key={style}
            type="button"
            onClick={() => update({ bgStyle: style })}
            className={cn(
              "h-9 rounded-lg px-4 text-[13px] font-medium raised transition-colors",
              bgStyle === style
                ? "bg-text-1 text-black font-semibold shadow-sm"
                : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
            )}
          >
            {t(`settings.bgStyles.${style}`)}
          </button>
        ))}
      </div>

      {/* Options for "glass" style */}
      {bgStyle === "glass" && (
        <div className="flex flex-col gap-3.5 border-t border-white/5 pt-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-text-2">{t("settings.glassOpacity")}</span>
              <span className="font-medium tabular-nums text-text-1">
                {Math.round(glassOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={glassOpacity}
              onChange={(e) => update({ glassOpacity: parseFloat(e.target.value) })}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
            />
            <p className="text-[11px] text-text-3">{t("settings.glassOpacityHint")}</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-text-2">{t("settings.glassBlur")}</span>
              <span className="font-medium tabular-nums text-text-1">
                {Math.round(glassBlur)}px
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={glassBlur}
              onChange={(e) => update({ glassBlur: parseFloat(e.target.value) })}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] text-text-1">{t("settings.glassBlurScene")}</p>
              <p className="mt-1 text-[11px] text-text-3">{t("settings.glassBlurSceneHint")}</p>
            </div>
            <OpenCodeSwitch label={t("settings.glassBlurScene")} on={config.glassBlurScene === true} onChange={(value) => update({ glassBlurScene: value })} />
          </div>
        </div>
      )}

      {/* Options for "dynamic" style */}
      {bgStyle === "dynamic" && (
        <div className="flex flex-col gap-3.5 border-t border-white/5 pt-3">
          <p className="text-[12px] text-text-2">{t("settings.dynamicHint")}</p>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-text-2">{t("settings.dynamicBlur")}</span>
              <span className="font-medium tabular-nums text-text-1">
                {Math.round(dynamicBlur)}px
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={80}
              step={2}
              value={dynamicBlur}
              onChange={(e) => update({ dynamicBlur: parseFloat(e.target.value) })}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-text-2">{t("settings.dynamicOpacity")}</span>
              <span className="font-medium tabular-nums text-text-1">
                {Math.round(dynamicOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={dynamicOpacity}
              onChange={(e) => update({ dynamicOpacity: parseFloat(e.target.value) })}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
            />
          </div>
        </div>
      )}

      {/* Custom image/GIF wallpaper section (relevant for default & glass styles) */}
      {bgStyle !== "dynamic" && (
        <div className="flex flex-col gap-3.5 border-t border-white/5 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-3">
            {t("settings.customBackground")}
          </p>

          {customBg ? (
            <div className="relative flex h-36 w-full items-end justify-end overflow-hidden rounded-xl border border-white/10 bg-black">
              <div
                className="absolute -inset-6 bg-cover bg-center"
                style={{
                  backgroundImage: `url("${customBg}")`,
                  opacity,
                  filter: blur > 0 ? `blur(${blur}px)` : undefined,
                }}
              />
              <button
                onClick={() => update({ customBackground: null })}
                className="relative z-10 m-3 flex h-9 items-center gap-2 rounded-lg bg-black/70 px-3.5 text-[13px] font-semibold text-accent-strong backdrop-blur-md raised transition-colors hover:bg-black/90"
              >
                <Trash2 size={14} />
                {t("settings.bgRemove")}
              </button>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const file = e.dataTransfer.files?.[0];
                if (file) handleFile(file);
              }}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-surface-2/40 p-6 transition-colors hover:border-accent/60 hover:bg-surface-2/80"
            >
              <Upload size={20} className="text-text-3" />
              <div className="text-center">
                <p className="text-[13px] font-medium text-text-1">{t("settings.bgDropzone")}</p>
                <p className="text-[11px] text-text-3">{t("settings.bgFormats")}</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && urlInput.trim()) {
                  update({ customBackground: urlInput.trim() });
                  setUrlInput("");
                }
              }}
              placeholder={t("settings.bgUrlPlaceholder")}
              spellCheck={false}
              className="h-10 flex-1 rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised placeholder:text-text-3 focus:ring-1 focus:ring-white/15"
            />
            <button
              onClick={() => {
                if (urlInput.trim()) {
                  update({ customBackground: urlInput.trim() });
                  setUrlInput("");
                }
              }}
              disabled={!urlInput.trim()}
              className="h-10 shrink-0 rounded-lg bg-surface-3 px-4 text-[13px] font-semibold text-text-1 raised transition-colors hover:bg-elevated disabled:cursor-default disabled:text-text-3"
            >
              {t("settings.bgApplyUrl")}
            </button>
          </div>

          {customBg && (
            <div className="flex flex-col gap-3.5 border-t border-white/5 pt-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-[13px]">
                  <span className="text-text-2">{t("settings.bgOpacity")}</span>
                  <span className="font-medium tabular-nums text-text-1">{Math.round(opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={opacity}
                  onChange={(e) => update({ backgroundOpacity: parseFloat(e.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-[13px]">
                  <span className="text-text-2">{t("settings.bgBlur")}</span>
                  <span className="font-medium tabular-nums text-text-1">{Math.round(blur)}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={blur}
                  onChange={(e) => update({ backgroundBlur: parseFloat(e.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function HomeLayoutCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return <Card className="flex items-center justify-between gap-4">
    <div><p className="text-sm text-text-1">{t("widgets.customize")}</p><p className="mt-1 text-xs text-text-3">{t("widgets.hint")}</p></div>
    <button type="button" onClick={() => { useHomeEditor.getState().setOpen(true); navigate("/"); }} className="shrink-0 rounded-lg bg-surface-2 px-3 py-2 text-xs text-text-1">{t("widgets.openEditor")}</button>
  </Card>;
}

function HomeContentCard() {
  const { t } = useTranslation();
  const { config, update } = useConfig();
  return <Card className="flex flex-col gap-4">
      {/* SoundCloud Popular Charts Toggle */}
      <div className="flex items-center justify-between gap-4 ">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-text-1">{t("settings.soundcloudCharts")}</p>
          <p className="mt-0.5 text-[12px] text-text-3">{t("settings.soundcloudChartsHint")}</p>
        </div>
        <OpenCodeSwitch
          on={config.soundcloudChartsEnabled !== false}
          onChange={(next) => update({ soundcloudChartsEnabled: next })}
        />
      </div>

      {/* SoundCloud Fresh Releases Toggle */}
      <div className="flex items-center justify-between gap-4 ">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-text-1">{t("settings.soundcloudStream")}</p>
          <p className="mt-0.5 text-[12px] text-text-3">{t("settings.soundcloudStreamHint")}</p>
        </div>
        <OpenCodeSwitch
          on={config.soundcloudStreamEnabled !== false}
          onChange={(next) => update({ soundcloudStreamEnabled: next })}
        />
      </div>
    </Card>;
}

function WaveModesCard() {
  const { t, i18n } = useTranslation();
  const connected = useConfig(s => Boolean(s.config.yandexToken));
  const { load, error } = useStations();
  useEffect(() => { if (connected) void load(i18n.language); }, [load, i18n.language, connected]);
  return <Card className="flex flex-col gap-3">
    <p className="text-xs text-text-3">{t("settings.waveModesHint")}</p>
    {connected ? (error ? <button type="button" className="w-fit text-sm text-text-2" onClick={() => void load(i18n.language, true)}>{t("common.retry")}</button> : <WaveStationSettings />) : <p className="text-sm text-text-2">{t("settings.categories.stationsLogin")}</p>}
  </Card>;
}

function WeatherCard() {
  const { t } = useTranslation();
  const { config, update } = useConfig();
  const effect = config.weatherEffect ?? "none";
  const intensity = config.weatherIntensity ?? 1.0;
  const isEnabled = effect !== "none";
  const profileKey = effect === "none" ? "rain" : effect;
  const profile = config.weatherProfiles?.[profileKey] ?? {};
  const updateProfile = (partial: typeof profile) => update({ weatherProfiles: { ...config.weatherProfiles, [profileKey]: { ...profile, ...partial } } });

  const weatherOptions = [
    { id: "none", label: t("settings.weatherNone", "Off"), icon: X },
    { id: "rain", label: t("settings.weatherRain", "Rain"), icon: CloudRain },
    { id: "snow", label: t("settings.weatherSnow", "Snow"), icon: Snowflake },
    { id: "leaves", label: t("settings.weatherLeaves", "Leaves"), icon: Leaf },
  ] as const;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-text-2">
            {effect === "snow" ? <Snowflake size={18} /> : effect === "leaves" ? <Leaf size={18} /> : <CloudRain size={18} />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-1">{t("settings.subWeather", "Weather & Atmosphere")}</p>
            <p className="mt-0.5 text-[13px] text-text-2">{t("settings.weatherAtmosphereHint", "Atmospheric animated effects behind interface panels.")}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 shrink-0">
          {weatherOptions.map((opt) => {
            const Icon = opt.icon;
            const active = effect === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({ weatherEffect: opt.id })}
                className={cn(
                  "flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold raised transition-colors cursor-pointer",
                  active
                    ? "bg-text-1 text-black font-bold"
                    : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1"
                )}
              >
                <Icon size={14} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isEnabled && (
        <div className="flex flex-col gap-3.5 border-t border-white/5 pt-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-text-2">{t("settings.weatherIntensity")}</span>
              <span className="font-medium tabular-nums text-text-1">
                {intensity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={intensity}
              onChange={(e) => update({ weatherIntensity: parseFloat(e.target.value) })}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
            />
          </div>
          <div className="flex items-center justify-between text-[13px] text-text-2">
            <span>{t("settings.weatherColor")}</span>
            <div className="flex items-center gap-2">
              <input type="color" aria-label={t("settings.weatherColor")} value={profile.color ?? (effect === "rain" ? "#dcebff" : effect === "snow" ? "#ffffff" : "#d97706")} onChange={(e) => updateProfile({ color: e.target.value })} className="h-7 w-9 cursor-pointer rounded border border-white/10 bg-transparent" />
              <button type="button" onClick={() => updateProfile({ color: undefined })} className="text-xs text-text-3 hover:text-text-1">{t("common.reset", "Reset")}</button>
            </div>
          </div>
          {(["size", "width", "speed"] as const).filter((key) => effect !== "snow" || key !== "width").map((key) => <div key={key} className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]"><span className="text-text-2">{t(`settings.weather${key === "size" ? effect === "rain" ? "Length" : "Size" : key === "width" ? "Width" : "Speed"}`)}</span><span className="tabular-nums text-text-1">{(profile[key] ?? 1).toFixed(1)}x</span></div>
            <input aria-label={t(`settings.weather${key === "size" ? effect === "rain" ? "Length" : "Size" : key === "width" ? "Width" : "Speed"}`)} type="range" min={0.3} max={3} step={0.1} value={profile[key] ?? 1} onChange={(e) => updateProfile({ [key]: Number(e.target.value) })} className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent" />
          </div>)}
        </div>
      )}
    </Card>
  );
}

const VISUALIZER_PRESETS: { id: string; color: string }[] = [
  { id: "accent", color: "#e12d2d" },
  { id: "ocean", color: "#38bdf8" },
  { id: "sunset", color: "#fb923c" },
  { id: "violet", color: "#a78bfa" },
];

function VisualizerCard() {
  const { t } = useTranslation();
  const { config, update } = useConfig();
  const enabled = config.visualizerEnabled === true;
  const position = config.visualizerPosition ?? "bottom";
  const size = config.visualizerSize ?? 1.0;
  const color = config.visualizerColor ?? "accent";

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-2">
            <AudioWaveform size={18} className="text-text-2" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-1">{t("settings.visualizer")}</p>
            <p className="mt-0.5 text-[13px] text-text-2">{t("settings.visualizerHint")}</p>
          </div>
        </div>
        <OpenCodeSwitch on={enabled} onChange={(v) => update({ visualizerEnabled: v })} />
      </div>

      {enabled && (
        <div className="flex flex-col gap-3.5 border-t border-white/5 pt-3">
          {/* Neon Glow */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-medium text-text-1">{t("settings.visualizerNeon")}</p>
              <p className="mt-0.5 text-[12px] text-text-3">{t("settings.visualizerNeonHint")}</p>
            </div>
            <OpenCodeSwitch
              on={config.visualizerNeon !== false}
              onChange={(v) => update({ visualizerNeon: v })}
            />
          </div>

          {/* Show in Zen mode */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-medium text-text-1">{t("settings.visualizerZen")}</p>
              <p className="mt-0.5 text-[12px] text-text-3">{t("settings.visualizerZenHint")}</p>
            </div>
            <OpenCodeSwitch
              on={config.visualizerInZen === true}
              onChange={(v) => update({ visualizerInZen: v })}
            />
          </div>

          {/* Zen extra blur */}
          {config.visualizerInZen === true && (
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[13px]">
                <span className="text-text-2">{t("settings.zenBlur")}</span>
                <span className="font-medium tabular-nums text-text-1">
                  {Math.round(config.zenBlur ?? 0)}px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={config.zenBlur ?? 0}
                onChange={(e) => update({ zenBlur: parseFloat(e.target.value) })}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
              />
            </div>
          )}

          {/* Style */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[13px] text-text-2">{t("settings.visualizerStyle")}</p>
            <div className="flex flex-wrap gap-2">
              {(["bars", "pulse", "circle"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => update({ visualizerStyle: s })}
                  className={cn(
                    "h-9 rounded-lg px-3.5 text-[13px] font-medium raised transition-colors",
                    (config.visualizerStyle ?? "bars") === s
                      ? "bg-text-1 text-black font-semibold"
                      : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                  )}
                >
                  {t(`settings.visualizerStyles.${s}`)}
                </button>
              ))}
            </div>
          </div>

          {/* Position (only relevant for bars) */}
          {(config.visualizerStyle ?? "bars") === "bars" && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-[13px] text-text-2">{t("settings.visualizerPosition")}</p>
              <div className="flex flex-wrap gap-1.5">
                {(["bottom", "top", "left", "right", "edges"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => update({ visualizerPosition: p })}
                    className={cn(
                      "h-8.5 rounded-lg px-3 text-[12px] font-medium raised transition-colors",
                      position === p
                        ? "bg-text-1 text-black font-semibold"
                        : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                    )}
                  >
                    {t(`settings.visualizerPos.${p}`)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Size */}
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-text-2">{t("settings.visualizerSize")}</span>
              <span className="font-medium tabular-nums text-text-1">
                {Math.round(size * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2}
              step={0.05}
              value={size}
              onChange={(e) => update({ visualizerSize: parseFloat(e.target.value) })}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
            />
          </div>

          {/* Color */}
          <div className="flex items-center justify-between gap-4">
            <p className="text-[13px] text-text-2">{t("settings.visualizerColor")}</p>
            <div className="flex items-center gap-2">
              {VISUALIZER_PRESETS.map((p) => {
                const swatchColor = p.id === "accent" ? (config.accentColor || p.color) : p.color;
                return (
                  <button
                    key={p.id}
                    onClick={() => update({ visualizerColor: p.id })}
                    title={t(`settings.visualizerPreset.${p.id}`)}
                    className={cn(
                      "h-7 w-7 rounded-full ring-2 transition-all",
                      color === p.id
                        ? "scale-110 ring-white/70"
                        : "ring-white/10 hover:ring-white/30",
                    )}
                    style={{ backgroundColor: swatchColor }}
                  />
                );
              })}
              <button
                onClick={() => update({ visualizerColor: "rainbow" })}
                title={t("settings.visualizerPreset.rainbow")}
                className={cn(
                  "h-7 w-7 rounded-full ring-2 transition-all",
                  "bg-[conic-gradient(#f87171,#fbbf24,#4ade80,#38bdf8,#a78bfa,#f87171)]",
                  color === "rainbow"
                    ? "scale-110 ring-white/70"
                    : "ring-white/10 hover:ring-white/30",
                )}
              />
              <label
                title={t("settings.visualizerPreset.custom")}
                className={cn(
                  "relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-dashed border-white/25 ring-2 transition-all",
                  color.startsWith("custom:")
                    ? "ring-white/70"
                    : "ring-transparent hover:ring-white/30",
                )}
                style={
                  color.startsWith("custom:")
                    ? { backgroundColor: color.slice(7) }
                    : undefined
                }
              >
                <Palette size={12} className="text-text-2" />
                <input
                  type="color"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value={color.startsWith("custom:") ? color.slice(7) : "#e12d2d"}
                  onChange={(e) => update({ visualizerColor: `custom:${e.target.value}` })}
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function DiscordCard() {
  const { t } = useTranslation();
  const { config, update } = useConfig();
  const on = config.discordRpcEnabled;
  const translateRu = config.discordRpcTranslate ?? false;

  const toggle = (next: boolean) => {
    update({ discordRpcEnabled: next });
    void ipc("rpc_set_enabled", { enabled: next }).catch(() => {});
  };

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text-1">Discord Rich Presence</p>
          <p className="mt-0.5 text-[13px] text-text-2">{t("settings.discordHint")}</p>
        </div>
        <OpenCodeSwitch on={on} onChange={toggle} />
      </div>

      {on && (
        <>
          <div className="flex items-center justify-between gap-4 border-t border-white/5 pt-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-1">{t("settings.discordRpcTranslate")}</p>
              <p className="mt-0.5 text-[13px] text-text-2">{t("settings.discordRpcTranslateHint")}</p>
            </div>
            <OpenCodeSwitch
              on={translateRu}
              onChange={(next) => update({ discordRpcTranslate: next })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-white/5 pt-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-1">{t("settings.discordRpcLocalCovers")}</p>
              <p className="mt-0.5 text-[13px] text-text-2">{t("settings.discordRpcLocalCoversHint")}</p>
            </div>
            <OpenCodeSwitch
              on={config.discordRpcLocalCovers ?? true}
              onChange={(next) => update({ discordRpcLocalCovers: next })}
            />
          </div>
        </>
      )}
    </Card>
  );
}

function AboutVersionRow() {
  const { t } = useTranslation();
  const checking = useUpdater((s) => s.checking);
  const check = useUpdater((s) => s.check);
  const toast = useToast((s) => s.show);

  const handleCheckUpdate = async () => {
    await check(false);
    const up = useUpdater.getState().update;
    if (!up) {
      toast(t("update.latest", "You have the latest version"));
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 border-t border-white/5 pt-3">
      <div className="flex items-center gap-3 min-w-0">
        <Info size={16} className="shrink-0 text-text-3" />
        <p className="text-[13px] text-text-2">Yoxium — v0.6.18</p>
      </div>
      <button
        type="button"
        onClick={() => void handleCheckUpdate()}
        disabled={checking}
        className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1 text-xs font-semibold raised transition-colors border border-white/10 disabled:opacity-50 cursor-pointer"
      >
        <RefreshCw size={13} className={cn(checking && "animate-spin")} />
        <span>
          {checking
            ? t("update.checking", "Checking…")
            : t("update.checkUpdates", "Check for updates")}
        </span>
      </button>
    </div>
  );
}

function DownloadDirectoryCard() {
  const { t } = useTranslation();
  const { config, update } = useConfig();
  const isMobile = useIsMobile();
  const [defaultDir, setDefaultDir] = useState<string>("");
  const [inputValue, setInputValue] = useState<string>(config.downloadDir ?? "");

  useEffect(() => {
    if (inTauri) {
      void ipc<string>("get_default_download_dir")
        .then((dir) => setDefaultDir(dir))
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    setInputValue(config.downloadDir ?? "");
  }, [config.downloadDir]);

  const handleBrowse = async () => {
    try {
      const selected = await ipc<string | null>("choose_download_dir", {
        currentDir: config.downloadDir || defaultDir || undefined,
      });
      if (selected) {
        setInputValue(selected);
        update({ downloadDir: selected });
      }
    } catch {
      // dialog dismissed or unsupported
    }
  };

  const handleReset = () => {
    setInputValue("");
    update({ downloadDir: null });
  };

  const handleCommitInput = () => {
    const trimmed = inputValue.trim();
    if (trimmed) {
      update({ downloadDir: trimmed });
    } else {
      update({ downloadDir: null });
    }
  };

  const handleOpenFolder = () => {
    void ipc("open_download_dir").catch(() => {});
  };

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-2">
          <FolderDown size={18} className="text-text-2" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text-1">{t("settings.downloadsPath")}</p>
          <p className="mt-0.5 text-[13px] text-text-2">{t("settings.downloadsPathHint")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onBlur={handleCommitInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleCommitInput();
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder={defaultDir || t("settings.defaultPath")}
            spellCheck={false}
            className={cn(
              "h-10 flex-1 min-w-[200px] rounded-lg bg-surface-2 px-3.5 text-sm text-text-1 outline-none raised font-mono text-[13px]",
              "placeholder:text-text-3 focus:ring-1 focus:ring-white/15"
            )}
          />

          {!isMobile && (
            <>
              <button
                type="button"
                onClick={() => void handleBrowse()}
                className="h-10 px-3.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-text-1 text-xs font-semibold raised border border-white/10 transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FolderDown size={15} />
                <span>{t("settings.browse")}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenFolder}
                className="h-10 px-3.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-text-1 text-xs font-semibold raised border border-white/10 transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                title={t("settings.openFolder")}
              >
                <FolderOpen size={15} />
                <span className="hidden sm:inline">{t("settings.openFolder")}</span>
              </button>
            </>
          )}

          {Boolean(config.downloadDir) && (
            <button
              type="button"
              onClick={handleReset}
              className="h-10 px-3 rounded-lg bg-surface-2 hover:bg-surface-3 text-text-2 hover:text-text-1 text-xs font-semibold raised border border-white/10 transition-colors shrink-0 cursor-pointer"
              title={t("common.reset", "Reset")}
            >
              <RotateCcw size={15} />
            </button>
          )}
        </div>

        {isMobile && (
          <p className="text-[12px] text-text-3">
            {t("settings.androidDownloadsNote")}
          </p>
        )}
      </div>
    </Card>
  );
}

export function Settings() {
  const { t, i18n } = useTranslation();
  const { config, update } = useConfig();
  const { activeTab, setActiveTab } = useSettingsTab();
  const category = SETTINGS_CATEGORIES.find(item => item.id === activeTab);
  const [testAnimOpen, setTestAnimOpen] = useState(false);

  useEffect(() => {
    try {
      const mainEl = document.querySelector("main");
      if (mainEl) {
        mainEl.scrollTo({ top: 0, behavior: "auto" });
      }
    } catch {}
  }, [activeTab]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 sm:p-6 fade-in pb-16">
      {/* Page Title & Header */}
      <h1 className="font-syncopate uppercase tracking-wider text-xl sm:text-2xl font-bold text-text-1">
        {activeTab === "about" ? t("settings.title") : t(category?.labelKey ?? "settings.title")}
      </h1>

      <nav aria-label={t("settings.title")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:hidden">
        {SETTINGS_CATEGORIES.map(({ id: tab, labelKey }) => (
          <button key={tab} type="button" onClick={() => setActiveTab(tab)} aria-pressed={activeTab === tab} className={cn("h-9 shrink-0 rounded-md px-3 text-[13px] font-medium transition-colors", activeTab === tab ? "bg-text-1 text-black" : "text-text-2 hover:bg-surface-2 hover:text-text-1")}>
            {t(labelKey)}
          </button>
        ))}
      </nav>

      {activeTab !== "about" && <p className="text-sm leading-relaxed text-text-3">{t(`settings.categories.${activeTab}Hint`)}</p>}

      {activeTab === "general" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title={t("settings.subLocalization", "Regional & Language")}>
            <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-medium text-text-1">{t("settings.language")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    update({ language: "en" });
                    void i18n.changeLanguage("en");
                  }}
                  className={cn(
                    "h-9 rounded-lg px-4 text-[13px] font-medium raised transition-colors",
                    config.language === "en"
                      ? "bg-text-1 text-black font-semibold"
                      : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                  )}
                >
                  English
                </button>
                <button
                  onClick={() => {
                    update({ language: "ru" });
                    void i18n.changeLanguage("ru");
                  }}
                  className={cn(
                    "h-9 rounded-lg px-4 text-[13px] font-medium raised transition-colors",
                    config.language === "ru"
                      ? "bg-text-1 text-black font-semibold"
                      : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                  )}
                >
                  {t("settings.languageRu")}
                </button>
              </div>
            </Card>
          </SubSection>

          <SubSection title={t("settings.subDownloads", "Downloads")}>
            <DownloadDirectoryCard />
          </SubSection>

          <SubSection title={t("settings.sections.behavior", "Window & Notifications")}>
            <Card className="flex flex-col divide-y divide-white/5 p-0 overflow-hidden">
              {/* Close to system tray */}
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.closeToTray")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.closeToTrayHint")}</p>
                </div>
                <OpenCodeSwitch
                  on={config.closeToTray !== false}
                  onChange={(v) => update({ closeToTray: v })}
                />
              </div>

              {/* Track change desktop notifications */}
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.trackNotifications")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.trackNotificationsHint")}</p>
                </div>
                <OpenCodeSwitch
                  on={config.trackNotifications === true}
                  onChange={(v) => update({ trackNotifications: v })}
                />
              </div>

            </Card>
          </SubSection>

          <SubSection title={t("shortcuts.title")}><Card className="p-0">
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("shortcuts.title", "Keyboard Shortcuts")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("shortcuts.subtitle", "Quick controls for playback and navigation")}</p>
                </div>
                <button
                  type="button"
                  onClick={() => useShortcutsDialog.getState().setOpen(true)}
                  className="flex items-center gap-2 h-8 px-3 rounded-lg bg-surface-2 hover:bg-surface-3 text-text-1 text-xs font-semibold raised border border-white/10 transition-colors"
                >
                  <Keyboard size={14} />
                  <span>{t("settings.shortcutsBtn", "View Shortcuts")}</span>
                </button>
              </div>
            </Card></SubSection>
        </div>
      )}

      {activeTab === "services" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title={t("settings.subYoxiHub", "YOXI HUB & Premium")}>
            <YoxiumAccountCard />
          </SubSection>

          <SubSection title={t("settings.subStreaming", "Music Providers")}>
            <YandexCard />
            <SoundCloudCard />
            <SpotifyCard />
            <DeezerCard />
            <VkCard />
            <YouTubeMusicCard />
          </SubSection>

          <SubSection title={t("settings.subNetwork", "Network & Proxy Routing")}>
            <NetworkRoutingCard />
          </SubSection>
        </div>
      )}

      {activeTab === "playback" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title={t("settings.subEqualizer", "Sound Processing")}>
            <Card className="flex flex-col divide-y divide-white/5 p-0 overflow-hidden">
              {/* Equalizer */}
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("eq.title", "Equalizer")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">
                    {config.equalizerEnabled
                      ? `${t("eq.enabled", "Enabled")} • ${config.equalizerPreset || "flat"}`
                      : t("eq.disabled", "Disabled")}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => useEqualizerModal.getState().setOpen(true)}
                    className="h-8 px-3 rounded-lg bg-surface-2 hover:bg-surface-3 text-text-1 text-xs font-semibold raised border border-white/10 transition-colors"
                  >
                    {t("eq.configure", "Configure")}
                  </button>
                  <OpenCodeSwitch
                    on={config.equalizerEnabled === true}
                    onChange={(v) => {
                      update({ equalizerEnabled: v });
                      applyEqualizerSettings(v, config.equalizerBands);
                    }}
                  />
                </div>
              </div>

              {/* Smooth audio fades */}
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.fade")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.fadeHint")}</p>
                </div>
                <OpenCodeSwitch
                  on={config.fadeEnabled !== false}
                  onChange={(v) => update({ fadeEnabled: v })}
                />
              </div>
            </Card>
          </SubSection>

          <SubSection title={t("settings.subWaveEngine", "My Wave Engine")}>
            <Card className="flex flex-col divide-y divide-white/5 p-0 overflow-hidden">
              {/* Discover new tracks in My Wave */}
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.waveSkipLiked")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.waveSkipLikedHint")}</p>
                </div>
                <OpenCodeSwitch
                  on={config.waveSkipLiked === true}
                  onChange={(v) => update({ waveSkipLiked: v })}
                />
              </div>

              {/* Continuous autoplay for My Wave */}
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.waveAutoplay")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.waveAutoplayHint")}</p>
                </div>
                <OpenCodeSwitch
                  on={config.waveAutoplay !== false}
                  onChange={(v) => update({ waveAutoplay: v })}
                />
              </div>
            </Card>
          </SubSection>

          <SubSection title={t("settings.waveModes")}><WaveModesCard /></SubSection>

          <SubSection title={t("settings.playerBarPosition")}><PlayerPositionSettings /></SubSection>
          <SubSection title={t("settings.subZen", "Zen Mode")}>
            <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-medium text-text-1">{t("settings.zenLayout")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["cover", "lyrics", "queue"] as ZenLayout[]).map((v) => (
                  <ZenLayoutOption
                    key={v}
                    value={v}
                    current={config.zenLayout}
                    onPick={(zenLayout) => update({ zenLayout })}
                    label={t(`settings.zen${v[0].toUpperCase()}${v.slice(1)}`)}
                  />
                ))}
              </div>
            </Card>
            <ZenAppearanceSettings />
          </SubSection>

          <SubSection title={t("settings.sections.miniPlayer")}><Card className="p-0">
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.miniPlayerRepeat")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.miniPlayerRepeatHint")}</p>
                </div>
                <OpenCodeSwitch
                  on={config.miniPlayerRepeat !== false}
                  onChange={(v) => update({ miniPlayerRepeat: v })}
                />
              </div>
            </Card></SubSection>
        </div>
      )}

      {activeTab === "style" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title={t("settings.subTheme", "Color Palette & Accents")}>
            {/* Accent Color Card */}
            <Card className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.accent")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_PRESETS.map((p) => {
                    const currentAccent = config.accentColor || DEFAULT_ACCENT;
                    const isSelected = currentAccent.toLowerCase() === p.color.toLowerCase();
                    return (
                      <button
                        key={p.id}
                        onClick={() => {
                          update({ accentColor: p.color });
                          applyAccentColor(p.color);
                        }}
                        title={t(`settings.accentPreset.${p.id}`, p.id)}
                        className={cn(
                          "h-7 w-7 rounded-full ring-2 transition-all",
                          isSelected
                            ? "scale-110 ring-white/70 shadow-md"
                            : "ring-white/10 hover:ring-white/30",
                        )}
                        style={{ backgroundColor: p.color }}
                      />
                    );
                  })}

                  {/* Custom accent color picker */}
                  {(() => {
                    const currentAccent = config.accentColor || DEFAULT_ACCENT;
                    const isPreset = ACCENT_PRESETS.some((p) => p.color.toLowerCase() === currentAccent.toLowerCase());
                    return (
                      <label
                        title={t("settings.accentCustom")}
                        className={cn(
                          "relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-dashed border-white/25 ring-2 transition-all",
                          !isPreset
                            ? "ring-white/70 scale-110 shadow-md"
                            : "ring-transparent hover:ring-white/30",
                        )}
                        style={!isPreset ? { backgroundColor: currentAccent } : undefined}
                      >
                        <Palette size={12} className={!isPreset ? "text-white" : "text-text-2"} />
                        <input
                          type="color"
                          className="absolute inset-0 cursor-pointer opacity-0"
                          value={currentAccent}
                          onChange={(e) => {
                            update({ accentColor: e.target.value });
                            applyAccentColor(e.target.value);
                          }}
                        />
                      </label>
                    );
                  })()}

                  <code className="ml-1 text-[12px] font-mono uppercase text-text-2">
                    {config.accentColor || DEFAULT_ACCENT}
                  </code>

                  {(config.accentColor || DEFAULT_ACCENT).toLowerCase() !== DEFAULT_ACCENT.toLowerCase() && (
                    <button
                      type="button"
                      onClick={() => {
                        update({ accentColor: DEFAULT_ACCENT });
                        applyAccentColor(DEFAULT_ACCENT);
                      }}
                      title={t("settings.accentReset")}
                      className="grid h-7 w-7 place-items-center rounded-lg bg-surface-2 text-text-3 transition-colors hover:bg-surface-3 hover:text-text-1"
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                </div>
              </div>
            </Card>

            {/* Wave Palette Card */}
            <Card className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.waveColor")}</p>
                </div>
                <div className="flex items-center gap-2">
                  {WAVE_PRESET_IDS.map((id) => {
                    const pal = getWavePalette(id, config.waveCustomColors);
                    const isSelected = (config.waveColor ?? "accent") === id;
                    return (
                      <button
                        key={id}
                        onClick={() => update({ waveColor: id })}
                        title={t(`settings.wavePreset.${id}`)}
                        className={cn(
                          "h-7 w-7 rounded-full ring-2 transition-all",
                          isSelected
                            ? "scale-110 ring-white/70 shadow-md"
                            : "ring-white/10 hover:ring-white/30",
                        )}
                        style={{
                          background: pal.previewGradient,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {config.waveColor === "custom" && (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/5 bg-surface-2/60 p-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-text-3">{t("settings.waveCustomColor1")}:</span>
                      <label
                        title={t("settings.waveCustomColor1")}
                        className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-white/20 ring-1 ring-white/20 hover:ring-white/40 transition-all overflow-hidden"
                        style={{ backgroundColor: config.waveCustomColors?.[0] || DEFAULT_WAVE_CUSTOM_COLORS[0] }}
                      >
                        <input
                          type="color"
                          className="absolute inset-0 cursor-pointer opacity-0"
                          value={config.waveCustomColors?.[0] || DEFAULT_WAVE_CUSTOM_COLORS[0]}
                          onChange={(e) => {
                            const c2 = config.waveCustomColors?.[1] || DEFAULT_WAVE_CUSTOM_COLORS[1];
                            update({ waveCustomColors: [e.target.value, c2] });
                          }}
                        />
                      </label>
                      <code className="text-[11px] font-mono uppercase text-text-2">
                        {config.waveCustomColors?.[0] || DEFAULT_WAVE_CUSTOM_COLORS[0]}
                      </code>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const c1 = config.waveCustomColors?.[0] || DEFAULT_WAVE_CUSTOM_COLORS[0];
                        const c2 = config.waveCustomColors?.[1] || DEFAULT_WAVE_CUSTOM_COLORS[1];
                        update({ waveCustomColors: [c2, c1] });
                      }}
                      title={t("settings.waveCustomSwap")}
                      className="grid h-7 w-7 place-items-center rounded-lg bg-surface-3 text-text-2 transition-colors hover:bg-elevated hover:text-text-1"
                    >
                      <ArrowLeftRight size={13} />
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="text-[12px] text-text-3">{t("settings.waveCustomColor2")}:</span>
                      <label
                        title={t("settings.waveCustomColor2")}
                        className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-white/20 ring-1 ring-white/20 hover:ring-white/40 transition-all overflow-hidden"
                        style={{ backgroundColor: config.waveCustomColors?.[1] || DEFAULT_WAVE_CUSTOM_COLORS[1] }}
                      >
                        <input
                          type="color"
                          className="absolute inset-0 cursor-pointer opacity-0"
                          value={config.waveCustomColors?.[1] || DEFAULT_WAVE_CUSTOM_COLORS[1]}
                          onChange={(e) => {
                            const c1 = config.waveCustomColors?.[0] || DEFAULT_WAVE_CUSTOM_COLORS[0];
                            update({ waveCustomColors: [c1, e.target.value] });
                          }}
                        />
                      </label>
                      <code className="text-[11px] font-mono uppercase text-text-2">
                        {config.waveCustomColors?.[1] || DEFAULT_WAVE_CUSTOM_COLORS[1]}
                      </code>
                    </div>
                  </div>

                  <div
                    className="h-3.5 w-28 shrink-0 rounded-full border border-white/10"
                    style={{
                      background: `linear-gradient(90deg, ${config.waveCustomColors?.[0] || DEFAULT_WAVE_CUSTOM_COLORS[0]}, ${config.waveCustomColors?.[1] || DEFAULT_WAVE_CUSTOM_COLORS[1]})`,
                    }}
                  />
                </div>
              )}
            </Card>
          </SubSection>

          <SubSection title={t("settings.subTypography", "Typography & Font")}>
            <Card className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("font.settingTitle", "Interface Font")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">
                    {config.customFontFamily
                      ? `${config.customFontFamily} • ${Math.round((config.fontSizeScale ?? 1.0) * 100)}%`
                      : `Inter Variable (${t("font.defaultBadge", "Default")}) • ${Math.round((config.fontSizeScale ?? 1.0) * 100)}%`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => useFontModal.getState().setOpen(true)}
                    className="h-8 px-3 rounded-lg bg-surface-2 hover:bg-surface-3 text-text-1 text-xs font-semibold raised border border-white/10 transition-colors cursor-pointer"
                  >
                    {t("font.configure", "Configure")}
                  </button>
                </div>
              </div>
            </Card>
          </SubSection>

          <SubSection title={t("settings.subBackground", "Background Style & Wallpaper")}>
            <BackgroundCard />
          </SubSection>
        </div>
      )}

      {activeTab === "effects" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title={t("settings.subAnimations", "Animations & Transitions")}>
            <Card className="flex flex-col divide-y divide-white/5 p-0 overflow-hidden">
              {/* Presets row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.animationStyle")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.animationStyleHint")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["smooth", t("settings.animationSmooth")],
                      ["fast", t("settings.animationFast")],
                      ["spring", t("settings.animationSpring")],
                      ["none", t("settings.animationNone")],
                      ["custom", t("settings.animationCustom")],
                    ] as const
                  ).map(([preset, label]) => {
                    const active = (config.animationPreset ?? "smooth") === preset;
                    return (
                      <button
                        key={preset}
                        onClick={() => update({ animationPreset: preset })}
                        className={cn(
                          "h-9 rounded-lg px-3.5 text-[13px] font-medium raised transition-colors cursor-pointer",
                          active
                            ? "bg-text-1 text-black font-semibold"
                            : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom tuning block when custom is picked */}
              {(config.animationPreset ?? "smooth") === "custom" && (
                <div className="flex flex-col gap-4 p-4 bg-surface-2/30 animate-in fade-in duration-200">
                  {/* Duration Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-text-2 font-medium">{t("settings.animationDuration")}</span>
                      <span className="font-mono tabular-nums text-xs font-semibold text-accent px-2 py-0.5 rounded bg-accent/10 border border-accent/20">
                        {config.customAnimationDuration ?? 240} ms
                      </span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={600}
                      step={10}
                      value={config.customAnimationDuration ?? 240}
                      onChange={(e) => update({ customAnimationDuration: parseInt(e.target.value, 10) })}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent"
                    />
                    <p className="text-[11px] text-text-3">{t("settings.animationDurationHint")}</p>
                  </div>

                  {/* Easing Selector */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/5">
                    <div>
                      <p className="text-[13px] font-medium text-text-2">{t("settings.animationEasing")}</p>
                      <p className="mt-0.5 text-[11px] text-text-3">{t("settings.animationEasingHint")}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ["smooth", t("settings.animationEasingSmooth")],
                          ["snappy", t("settings.animationEasingSnappy")],
                          ["spring", t("settings.animationEasingSpring")],
                          ["linear", t("settings.animationEasingLinear")],
                        ] as const
                      ).map(([easing, label]) => {
                        const active = (config.customAnimationEasing ?? "smooth") === easing;
                        return (
                          <button
                            key={easing}
                            onClick={() => update({ customAnimationEasing: easing })}
                            className={cn(
                              "h-8 rounded-lg px-3 text-xs font-medium raised transition-colors cursor-pointer",
                              active
                                ? "bg-text-1 text-black font-semibold"
                                : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                            )}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Interactive Tester Row */}
              <div className="flex flex-col gap-2.5 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-text-1">{t("settings.animationTest")}</p>
                    <p className="mt-0.5 text-[12px] text-text-3">{t("settings.animationTestHint")}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTestAnimOpen((prev) => !prev)}
                    className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface-2 hover:bg-surface-3 text-accent hover:text-accent-strong border border-accent/20 text-xs font-semibold raised transition-colors cursor-pointer"
                  >
                    <Sparkles size={13} className="text-accent" />
                    <span>{testAnimOpen ? t("settings.animationTestReset") : t("settings.animationTestPlay")}</span>
                  </button>
                </div>
                <div className="relative h-11 w-full overflow-hidden rounded-lg bg-surface-2/60 border border-white/5 p-1">
                  <div
                    style={{
                      left: testAnimOpen ? "calc(100% - 110px)" : "4px",
                      transition: "left var(--anim-duration) var(--anim-easing)",
                    }}
                    className="absolute top-1 bottom-1 w-[102px] flex items-center justify-center gap-2 rounded-md bg-accent px-2 text-xs font-semibold text-white shadow-md select-none"
                  >
                    <Sparkles size={13} className="shrink-0" />
                    <span className="whitespace-nowrap font-mono text-[11px] uppercase tracking-wider">
                      {(config.animationPreset ?? "smooth") === "none"
                        ? "0ms"
                        : (config.animationPreset ?? "smooth") === "custom"
                        ? `${config.customAnimationDuration ?? 240}ms`
                        : (config.animationPreset ?? "smooth").toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>
            </Card>
          </SubSection>

          <SubSection title={t("settings.subVisualizer", "Background Visualizer")}>
            <VisualizerCard />
          </SubSection>

          <SubSection title={t("settings.subWeather", "Atmosphere & Weather")}>
            <WeatherCard />
          </SubSection>
        </div>
      )}

      {activeTab === "library" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title={t("settings.sections.home")}><HomeLayoutCard /><HomeContentCard /></SubSection>

          <SubSection title={t("settings.sections.navigation", "Sidebar & Pins")}>
            <Card className="flex flex-col divide-y divide-white/5 p-0 overflow-hidden">
              {/* Sidebar Position (Left / Right) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.sidebarPosition")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.sidebarPositionHint")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["left", t("settings.sidebarPositionLeft")],
                      ["right", t("settings.sidebarPositionRight")],
                      ["top", t("settings.sidebarPositionTop", "Top")],
                      ["bottom", t("settings.sidebarPositionBottom", "Bottom")],
                    ] as const
                  ).map(([pos, label]) => (
                    <button
                      key={pos}
                      onClick={() => update({ sidebarPosition: pos })}
                      className={cn(
                        "h-9 rounded-lg px-4 text-[13px] font-medium raised transition-colors cursor-pointer",
                        (config.sidebarPosition ?? "left") === pos
                          ? "bg-text-1 text-black font-semibold"
                          : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Pinned Visibility */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.pinVisibility")}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["both", t("settings.pinBoth")],
                      ["sidebar", t("settings.pinSidebar")],
                      ["library", t("settings.pinLibrary")],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      onClick={() => update({ pinVisibility: mode })}
                      className={cn(
                        "h-9 rounded-lg px-4 text-[13px] font-medium raised transition-colors",
                        config.pinVisibility === mode
                          ? "bg-text-1 text-black font-semibold"
                          : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Group Pinned Tracks by Service */}
              <div className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="text-sm font-medium text-text-1">{t("settings.pinGroupByService")}</p>
                  <p className="mt-0.5 text-[12px] text-text-3">{t("settings.pinGroupByServiceHint")}</p>
                </div>
                <OpenCodeSwitch
                  on={config.pinGroupByService === true}
                  onChange={(v) => update({ pinGroupByService: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 p-4">
                <div><p className="text-sm font-medium text-text-1">{t("settings.pinsCollapsible")}</p><p className="mt-0.5 text-[12px] text-text-3">{t("settings.pinsCollapsibleHint")}</p></div>
                <OpenCodeSwitch label={t("settings.pinsCollapsible")} on={config.pinsCollapsible === true} onChange={(v) => update({ pinsCollapsible: v })} />
              </div>

            </Card>
          </SubSection>
        </div>
      )}

      {activeTab === "integrations" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title="Discord"><DiscordCard /></SubSection>

          <SubSection title={t("settings.sections.games")}><RobloxSettings /><RobloxSettings game="minecraft" /></SubSection>
        </div>
      )}

      {/* 5. About Tab */}
      {activeTab === "about" && (
        <div className="flex flex-col gap-6 fade-in">
          <SubSection title={t("settings.subAboutApp", "About Yoxium")}>
            <Card className="flex flex-col gap-4">
              {/* Telegram channel */}
              <button
                type="button"
                onClick={() => void openUrl("https://t.me/yoxium")}
                className="flex items-center gap-3 rounded-lg p-1 text-left transition-colors hover:bg-surface-2/60 cursor-pointer"
              >
                <img
                  src={rpcIcon}
                  alt="Yoxium"
                  draggable={false}
                  className="h-11 w-11 rounded-full object-cover ring-2 ring-white/15"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text-1">Yoxium</p>
                  <p className="text-[12px] text-text-2">t.me/yoxium</p>
                </div>
                <ExternalLink size={15} className="shrink-0 text-text-3" />
              </button>

              {/* Source code (FluffyGit) */}
              <div className="flex items-center justify-between gap-3 border-t border-white/5 pt-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={fluffyGitIcon}
                    alt="FluffyGit"
                    draggable={false}
                    className="h-4 w-4 shrink-0 object-contain"
                  />
                  <p className="text-[13px] text-text-2 truncate">
                    {t("about.sourceCode", "Source Code (FluffyGit)")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void openUrl("http://83.143.112.6:3000/TinyTosha/Yoxium/").catch(() => {})}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1 text-xs font-semibold raised transition-colors border border-white/10 cursor-pointer shrink-0"
                >
                  <ExternalLink size={13} />
                  <span>{t("about.openRepo", "Open")}</span>
                </button>
              </div>

              {/* Bug tracker / Issues */}
              <div className="flex items-center justify-between gap-3 border-t border-white/5 pt-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Bug size={16} className="shrink-0 text-accent" />
                  <p className="text-[13px] text-text-2 truncate">
                    {t("about.reportBug", "Bug Tracker (Issues)")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void openUrl("http://83.143.112.6:3000/TinyTosha/Yoxium/issues").catch(() => {})}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1 text-xs font-semibold raised transition-colors border border-white/10 cursor-pointer shrink-0"
                >
                  <ExternalLink size={13} />
                  <span>{t("about.openIssues", "Issues")}</span>
                </button>
              </div>

              {/* Version & Update check */}
              <AboutVersionRow />
            </Card>
          </SubSection>

          <SubSection title={t("settings.subCredits", "Team")}>
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="https://avatars.githubusercontent.com/u/259899852?v=4"
                  alt="TinyTosha"
                  draggable={false}
                  className="h-10 w-10 rounded-full object-cover ring-2 ring-white/15"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text-1">TinyTosha</p>
                  <p className="text-[12px] text-text-2">{t("about.toshaRole")}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 border-t border-white/5 pt-3">
                <img
                  src="http://83.143.112.6:3000/avatars/e03eebfc71406b96e1e63c1a71b93fb8f48b604af7e7888fc205b96bd69f8a68?size=512"
                  alt="ItsYomka"
                  draggable={false}
                  className="h-10 w-10 rounded-full object-cover ring-2 ring-white/15"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text-1">ItsYomka</p>
                  <p className="text-[12px] text-text-2">{t("about.yomkaRole")}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 border-t border-white/5 pt-3">
                <img
                  src="http://83.143.112.6:3000/FluffyGit/shit/raw/branch/main/shiii/photo_2026-10-05_20-40-09.jpg"
                  alt="Xira"
                  draggable={false}
                  className="h-10 w-10 rounded-full object-cover ring-2 ring-white/15"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text-1">Xira</p>
                  <p className="text-[12px] text-text-2">{t("about.xiraRole")}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 border-t border-white/5 pt-3">
                <div className="flex -space-x-2.5">
                  <img
                    src={glmLogo}
                    alt="GLM-5.3-Flash"
                    draggable={false}
                    className="h-10 w-10 rounded-full object-cover ring-2 ring-surface-1"
                  />
                  <img
                    src={geminiLogo}
                    alt="Gemini-3.8-high"
                    draggable={false}
                    className="h-10 w-10 rounded-full object-cover ring-2 ring-surface-1"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-text-1">
                    GLM-5.3-Flash
                    <Heart size={12} className="text-accent" fill="currentColor" strokeWidth={0} />
                    Gemini-3.8-high
                  </p>
                  <p className="text-[12px] text-text-2">{t("about.aiThanks")}</p>
                </div>
              </div>
            </Card>
          </SubSection>
          <SubSection title={t("settings.subContributors", "Contributors")}>
            <Card className="flex items-center justify-between gap-3">
              <p className="text-[13px] text-text-2">{t("about.noContributors")}</p>
              <button
                type="button"
                onClick={() => void openUrl("http://83.143.112.6:3000/TinyTosha/Yoxium/").catch(() => {})}
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1 text-xs font-semibold raised transition-colors border border-white/10 cursor-pointer shrink-0"
              >
                <img src={fluffyGitIcon} alt="" draggable={false} className="h-4 w-4 object-contain" />
                <span>FluffyGit</span>
                <ExternalLink size={13} />
              </button>
            </Card>
          </SubSection>
          <SubSection title={t("settings.subTesters", "Testers")}>
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="https://i.ibb.co/JwVWTCmr/photo-2026-07-12-03-16-22.jpg"
                  alt="Cherry"
                  draggable={false}
                  className="h-10 w-10 rounded-full object-cover ring-2 ring-white/15"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text-1">Cherry</p>
                  <p className="text-[12px] text-text-2">{t("about.cherryRole")}</p>
                </div>
              </div>
            </Card>
          </SubSection>
        </div>
      )}
    </div>
  );
}
