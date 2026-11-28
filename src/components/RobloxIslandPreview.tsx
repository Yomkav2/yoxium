import { Disc, Heart, Pause, Play, SkipBack, SkipForward, ThumbsDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { RobloxAppearance } from "../lib/roblox";
import type { RobloxConfig, Track } from "../lib/types";

export function RobloxIslandPreview({ settings, appearance, expanded, track, playing, isWave, liked, scale = 1 }: {
  settings: RobloxConfig;
  appearance: RobloxAppearance;
  expanded: boolean;
  track: Track | null;
  playing: boolean;
  isWave: boolean;
  liked: boolean;
  scale?: number;
}) {
  const { t } = useTranslation();
  const glass = appearance.style === "glass";
  const dynamic = appearance.style === "dynamic";
  const alpha = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, "0");
  return (
    <div className="flex min-h-28 items-center justify-center overflow-hidden rounded-lg bg-black/40 p-3">
      <div className="relative isolate max-w-full overflow-hidden border px-3 transition-all" style={{
        zoom: scale,
        paddingTop: expanded ? 12 : 0, paddingBottom: expanded ? 12 : 0,
        width: expanded ? settings.expandedWidth : settings.pillWidth,
        minHeight: expanded ? settings.expandedHeight : settings.pillHeight,
        borderRadius: expanded ? 28 : settings.pillHeight / 2,
        backgroundColor: glass ? `#121212${alpha(appearance.glassOpacity)}` : dynamic ? "#000000" : settings.backgroundColor + alpha(1 - settings.backgroundTransparency),
        backdropFilter: glass ? `blur(${appearance.glassBlur}px)` : undefined,
        borderColor: settings.glassBorderColor + alpha(1 - settings.glassBorderTransparency),
      }}>
        {dynamic && track?.cover && <>
          <img src={track.cover} alt="" className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover" style={{ opacity: appearance.dynamicOpacity }} />
          <div className="pointer-events-none absolute inset-0 -z-10" style={{ background: "linear-gradient(90deg,#000c,transparent 35%,transparent 65%,#000c)" }} />
          <div className="pointer-events-none absolute inset-0 -z-10" style={{ background: "linear-gradient(0deg,#000c,#0003 50%,#0009)" }} />
        </>}
        {glass && <div className="pointer-events-none absolute inset-0 -z-10" style={{ background: "linear-gradient(180deg,#ffffff0c,transparent 55%)" }} />}
        <div className="flex items-center gap-3" style={{ minHeight: expanded ? 60 : settings.pillHeight }}>
          {track?.cover ? <img src={track.cover} alt="" className="shrink-0 rounded-full object-cover" style={{ width: expanded ? 60 : 24, height: expanded ? 60 : 24 }} /> : <Disc className="shrink-0" size={expanded ? 60 : 24} style={{ color: settings.subtextColor }} />}
          <div className="min-w-0 flex-1">
            {isWave && <p className="truncate text-[10px] font-medium" style={{ color: settings.accentColor }}>{t("home.myWave")}</p>}
            <p className="truncate text-sm font-semibold" style={{ color: settings.textColor }}>{track?.title || t("settings.roblox.previewTitle")}</p>
            {expanded && <p className="truncate text-xs" style={{ color: settings.subtextColor }}>{track?.artist || "Yoxium"}</p>}
          </div>
          {!expanded && <span style={{ color: settings.accentColor }}>▂▆▃</span>}
        </div>
        {expanded && <>
          <p className="mt-2 truncate text-center text-xs" style={{ color: settings.lyricsColor }}>{settings.lyricsEnabled && settings.lyricsMode === "island" ? t("settings.roblox.previewLine") : "\u00a0"}</p>
          <div className="mt-2 h-1 rounded-full bg-white/10"><div className="h-full w-2/5 rounded-full" style={{ backgroundColor: settings.textColor }} /></div>
          <div className="relative mt-3 flex items-center justify-center gap-6" style={{ color: settings.textColor }}>
            <Heart className="absolute left-0" size={18} style={{ color: liked ? settings.accentColor : settings.subtextColor }} fill={liked ? "currentColor" : "none"} />
            {isWave && <ThumbsDown className="absolute right-0" size={18} style={{ color: settings.subtextColor }} />}
            <SkipBack size={20} />{playing ? <Pause size={26} /> : <Play size={26} />}<SkipForward size={20} />
          </div>
        </>}
      </div>
    </div>
  );
}
