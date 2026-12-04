import { openUrl } from "@tauri-apps/plugin-opener";
import { Copy, Download, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useToast } from "../lib/albums";
import { inTauri, ipc } from "../lib/ipc";
import { currentTrack, usePlayer } from "../lib/player";
import { DEFAULT_ROBLOX_CONFIG, DEFAULT_MINECRAFT_CONFIG, effectiveRobloxConfig, robloxAppearance, ROBLOX_SCRIPT, ROBLOX_SLIDERS } from "../lib/roblox";
import type { RobloxConfig } from "../lib/types";
import { OpenCodeSwitch } from "./OpenCodeSwitch";
import { RobloxIslandPreview } from "./RobloxIslandPreview";
import { useLikes } from "../lib/likes";

interface SyncStatus { connected: boolean; minecraftConnected: boolean; positionRevision: number; islandPosition: RobloxConfig["islandPosition"]; islandX: number; islandY: number }
const buttonStyle = "h-9 rounded-lg bg-surface-2 px-3 text-[13px] font-medium text-text-2 raised transition-colors hover:bg-surface-3 hover:text-text-1";

export function RobloxSettings({ game = "roblox" }: { game?: "roblox" | "minecraft" }) {
  const { t } = useTranslation();
  const { config, update } = useConfig();
  const minecraft = game === "minecraft";
  const defaults = minecraft ? DEFAULT_MINECRAFT_CONFIG : DEFAULT_ROBLOX_CONFIG;
  const profileKey = minecraft ? "minecraftProfiles" : "robloxProfiles";
  const settings = { ...defaults, ...config[game] };
  const effective = effectiveRobloxConfig(settings, config.accentColor);
  const appearance = robloxAppearance(config);
  const likes = useLikes();
  const profiles = config[profileKey] ?? [];
  const [profileName, setProfileName] = useState("");
  const [connected, setConnected] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const revision = useRef(0);
  const player = usePlayer();
  const track = currentTrack(player);
  const toast = useToast((s) => s.show);
  const change = (partial: Partial<RobloxConfig>) => update({ [game]: { ...settings, ...partial } });
  useEffect(() => {
    if (!inTauri) return;
    let active = true;
    let pending = false;
    const poll = async () => {
      if (pending) return;
      pending = true;
      try {
        const status = await ipc<SyncStatus>("game_sync_status");
        if (!active) return;
        setConnected(minecraft ? status.minecraftConnected : status.connected);
        if (!minecraft && status.positionRevision > revision.current) {
          revision.current = status.positionRevision;
          useConfig.setState((state) => ({ config: { ...state.config, roblox: { ...DEFAULT_ROBLOX_CONFIG, ...state.config.roblox, islandPosition: status.islandPosition, islandX: status.islandX, islandY: status.islandY } } }));
        }
      } catch { if (active) setConnected(false); }
      finally { pending = false; }
    };
    void poll();
    const timer = setInterval(() => void poll(), 1000);
    return () => { active = false; clearInterval(timer); };
  }, [minecraft]);
  const colors = ["backgroundColor", "textColor", "subtextColor", "accentColor", "glassBorderColor", "lyricsColor", "lyricsAccentColor"] as const;
  const saveProfile = () => {
    const name = profileName.trim();
    if (!name) return;
    const previous = profiles.find((p) => p.name === name);
    const next = { id: previous?.id ?? crypto.randomUUID(), name, settings: { ...settings } };
    update({ [profileKey]: previous ? profiles.map((p) => p.id === previous.id ? next : p) : [...profiles, next].slice(-20) });
    toast(t("settings.roblox.profileSaved"));
  };
  return (
    <div className="rounded-xl glass-surface bg-surface-1 p-4 raised">
      <details className="group">
        <summary className="cursor-pointer text-sm font-semibold text-text-1">{minecraft ? "Minecraft" : "Roblox"}</summary>
        <div className="mt-4 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-text-2" role="status">{t(`settings.${game}.${connected ? "connected" : "disconnected"}`)}</span>
            <button type="button" title={t(`settings.${game}.reset`)} aria-label={t(`settings.${game}.reset`)} className="grid h-7 w-7 place-items-center rounded-lg bg-surface-2 text-text-3 hover:text-text-1" onClick={() => change(defaults)}><RotateCcw size={12} /></button>
          </div>
          {minecraft ? <div>
            <button className={buttonStyle + " inline-flex items-center gap-2"} onClick={() => void openUrl("https://yoxi-hub.fun/yoxium/connect/minecraft").catch(() => toast(t("settings.minecraft.downloadFailed")))}><Download size={14} />{t("settings.minecraft.downloadMod")}</button>
            <p className="mt-2 text-[12px] text-text-3">{t("settings.minecraft.installHint")}</p>
          </div> : <div>
            <button className={buttonStyle + " flex items-center gap-2"} onClick={async () => {
              try { await navigator.clipboard.writeText(ROBLOX_SCRIPT); toast(t("settings.roblox.copied")); }
              catch { toast(t("settings.roblox.copyFailed")); }
            }}><Copy size={14} />{t("settings.roblox.copyScript")}</button>
            <p className="mt-2 text-[12px] text-text-3">{t("settings.roblox.scriptHint")}</p>
          </div>}
          <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-text-1">{t("settings.roblox.preview")}</p>
              <button type="button" className={buttonStyle} onClick={() => setExpanded(!expanded)}>{t(`settings.roblox.${expanded ? "collapse" : "expand"}`)}</button>
            </div>
            <p className="text-[12px] text-text-3">{t("settings.roblox.styleHint", { style: t(`settings.bgStyles.${appearance.style}`) })}</p>
            <RobloxIslandPreview scale={minecraft ? settings.islandScale : 1} settings={effective} appearance={appearance} expanded={expanded} track={track} playing={player.playing} isWave={Boolean(player.wave && track)} liked={Boolean(track && likes.isLiked(track))} />
          </div>
          <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
            <p className="text-[13px] font-semibold text-text-1">{t("settings.roblox.profiles")}</p>
            <div className="flex gap-2"><input aria-label={t("settings.roblox.profileName")} placeholder={t("settings.roblox.profileName")} maxLength={40} value={profileName} onChange={(e) => setProfileName(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg bg-surface-2 px-3 text-sm text-text-1 outline-none focus:ring-1 focus:ring-white/20" /><button className={buttonStyle} disabled={!profileName.trim()} onClick={saveProfile}>{t("settings.roblox.saveProfile")}</button></div>
            {profiles.map((profile) => <div key={profile.id} className="flex items-center justify-between gap-2"><button className={buttonStyle + " min-w-0 flex-1 truncate text-left"} onClick={() => { change({ ...defaults, ...profile.settings }); setProfileName(profile.name); }}>{profile.name}</button><button className="grid h-9 w-9 place-items-center rounded-lg text-text-3 hover:bg-surface-2 hover:text-text-1" aria-label={t("settings.roblox.deleteProfile", { name: profile.name })} onClick={() => update({ [profileKey]: profiles.filter((p) => p.id !== profile.id) })}><Trash2 size={14} /></button></div>)}
          </div>
          <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
            <div className="flex items-center justify-between gap-4"><div><p className="text-[13px] font-medium text-text-1">{t("settings.roblox.useAccentForText")}</p><p className="mt-1 text-[12px] text-text-3">{t("settings.roblox.accentTextHint")}</p></div><OpenCodeSwitch label={t("settings.roblox.useAccentForText")} on={settings.useAccentForText} onChange={(value) => change({ useAccentForText: value })} /></div>
            {colors.filter((key) => !settings.useAccentForText || !["textColor", "lyricsColor"].includes(key)).map((key) => <div key={key} className="flex items-center justify-between gap-4"><span className="text-[13px] text-text-2">{t(`settings.roblox.${key}`)}</span><div className="flex items-center gap-2"><code className="text-xs uppercase text-text-2">{settings[key]}</code><label className="relative h-7 w-7 cursor-pointer rounded-full ring-2 ring-white/10" style={{ backgroundColor: settings[key] }}><input type="color" aria-label={t(`settings.roblox.${key}`)} className="absolute inset-0 cursor-pointer opacity-0" value={settings[key]} onChange={(e) => change({ [key]: e.target.value })} /></label></div></div>)}
            {minecraft && <div><div className="mb-1.5 flex justify-between gap-2 text-[13px] text-text-2"><label htmlFor="minecraft-islandScale">{t("settings.minecraft.islandScale")}</label><span className="text-xs tabular-nums">{Math.round(settings.islandScale * 100)}%</span></div><input id="minecraft-islandScale" type="range" min={.5} max={2} step={.05} value={settings.islandScale} onChange={(e) => change({ islandScale: Number(e.target.value) })} className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent" /></div>}
            {ROBLOX_SLIDERS.map(({ key, min, max, step }) => <div key={key}><div className="mb-1.5 flex justify-between gap-2 text-[13px] text-text-2"><label htmlFor={`${game}-${key}`}>{t(`settings.${minecraft && key === "letterFadeTime" ? "minecraft" : "roblox"}.${key}`)}</label><span className="text-xs tabular-nums">{key.includes("Transparency") ? `${Math.round(settings[key] * 100)}%` : Number(settings[key].toFixed(2))}</span></div><input id={`${game}-${key}`} type="range" min={min} max={minecraft && key === "letterFadeTime" ? 8 : max} step={step} value={settings[key]} onChange={(e) => change({ [key]: Number(e.target.value) })} className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent" /></div>)}
          </div>
          <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
            {minecraft ? <p className="text-[12px] text-text-3">{t("settings.minecraft.positionHint")}</p> : <>
            <p className="text-[13px] font-semibold text-text-1">{t("settings.roblox.position")}</p>
            <select value={settings.islandPosition} onChange={(e) => change({ islandPosition: e.target.value as "top" | "bottom" | "custom" })} className="h-9 w-full rounded-lg border border-white/10 bg-surface-2 px-3 text-sm text-text-1 outline-none sm:w-64">{(["top", "bottom", "custom"] as const).map((position) => <option key={position} value={position}>{t(`settings.roblox.${position}`)}</option>)}</select>
            {settings.islandPosition === "custom" && (["islandX", "islandY"] as const).map((key) => <label key={key} className="text-[13px] text-text-2">{t(`settings.roblox.${key}`)}<input type="range" min={0} max={1} step={.01} value={settings[key]} onChange={(e) => change({ [key]: Number(e.target.value) })} className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent" /></label>)}
            <p className="text-[12px] text-text-3">{t("settings.roblox.dragHint")}</p></>}
            <div className="flex items-center justify-between gap-4"><p className="text-[13px] text-text-2">{t("settings.roblox.lyricsEnabled")}</p><OpenCodeSwitch label={t("settings.roblox.lyricsEnabled")} on={settings.lyricsEnabled} onChange={(value) => change({ lyricsEnabled: value })} /></div>
            <select value={settings.lyricsMode} onChange={(e) => change({ lyricsMode: e.target.value as "world" | "island" })} className="h-9 w-full rounded-lg border border-white/10 bg-surface-2 px-3 text-sm text-text-1 outline-none sm:w-64">{(["world", "island"] as const).map((mode) => <option key={mode} value={mode}>{t(`settings.roblox.${mode}Lyrics`)}</option>)}</select>
            {settings.lyricsMode === "world" && <>
              <div className="flex items-center justify-between gap-4"><p className="text-[13px] text-text-2">{t("settings.roblox.lyricsFollowPlayer")}</p><OpenCodeSwitch label={t("settings.roblox.lyricsFollowPlayer")} on={settings.lyricsFollowPlayer} onChange={(value) => change({ lyricsFollowPlayer: value })} /></div>
              <div className="flex items-center justify-between gap-4"><p className="text-[13px] text-text-2">{t("settings.roblox.lyricsFaceCamera")}</p><OpenCodeSwitch label={t("settings.roblox.lyricsFaceCamera")} on={settings.lyricsFaceCamera} onChange={(value) => change({ lyricsFaceCamera: value })} /></div>
            </>}
          </div>
          <div className="flex flex-col gap-3 border-t border-white/5 pt-4">
            <div className="flex items-center justify-between gap-4"><p className="text-[13px] text-text-1">{t(`settings.${game}.hotkeysEnabled`)}</p><OpenCodeSwitch label={t(`settings.${game}.hotkeysEnabled`)} on={settings.hotkeysEnabled} onChange={(value) => change({ hotkeysEnabled: value })} /></div>
            {settings.hotkeysEnabled && (["visibilityKey", "previousKey", "toggleKey", "nextKey"] as const).map((key) => <label key={key} className="flex items-center justify-between gap-3 text-[13px] text-text-2">{t(`settings.roblox.${key}`)}<input readOnly aria-label={t(`settings.roblox.${key}`)} value={settings[key]} className="h-9 w-20 rounded-lg bg-surface-2 text-center text-text-1 outline-none focus:ring-1 focus:ring-white/20" onKeyDown={(e) => {
              if (e.key === "Tab") return;
              e.preventDefault();
              const code = e.code.replace(/^Key/, "");
              if (e.altKey || e.ctrlKey || e.metaKey || !/^(F([1-9]|1[0-2])|[A-Z])$/.test(code)) return;
              if ((["visibilityKey", "previousKey", "toggleKey", "nextKey"] as const).some((other) => other !== key && settings[other] === code)) { toast(t("settings.roblox.duplicateKey")); return; }
              change({ [key]: code });
            }} /></label>)}
            <p className="text-[12px] text-text-3">{t("settings.roblox.keysHint")}</p>
          </div>
        </div>
      </details>
    </div>
  );
}
