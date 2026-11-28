import { canonicalWaveSeed } from "../lib/waveSeeds";
import { useEffect, useMemo } from "react";
import { Heart, ListMusic, Pause, Play, RotateCcw, Sparkles, ThumbsDown, UserX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useStations } from "../lib/stations";
import { currentTrack, usePlayer } from "../lib/player";
import { useLikes } from "../lib/likes";
import { useQueueDrawer } from "../lib/queueDrawer";
import { IconButton } from "./IconButton";
import { getWavePalette } from "../lib/theme";
import { cn } from "../lib/format";

export function WavePanel({ part = "both", modes, fullWidth = false }: { part?: "both" | "wave" | "stations"; modes?: string[] | null; fullWidth?: boolean }) {
  const { t, i18n } = useTranslation();
  const stations = useStations((s) => s.stations);
  const error = useStations((s) => s.error);
  const load = useStations((s) => s.load);
  const config = useConfig((s) => s.config);
  const palette = useMemo(() => getWavePalette(config.waveColor ?? "accent", config.waveCustomColors), [config.waveColor, config.waveCustomColors]);
  const wave = usePlayer((s) => s.wave);
  const playing = usePlayer((s) => s.playing);
  const track = usePlayer((s) => currentTrack(s));
  const liked = useLikes((s) => Boolean(s.loaded && track && s.isLiked(track)));
  useEffect(() => { if (part !== "wave" && config.yandexToken) void load(i18n.language); }, [part, load, i18n.language, config.yandexToken]);
  const visibleStations = useMemo(() => {
    const selection = modes ?? config.waveModes;
    const selected = selection ? new Set(selection.map(canonicalWaveSeed)) : null;
    return stations.filter((station) => !selected || selected.has(canonicalWaveSeed(station.seed)));
  }, [stations, config.waveModes, modes]);
  const active = Boolean(wave && playing);
  const play = () => {
    if (wave) usePlayer.getState().toggle();
    else void usePlayer.getState().startWave(["user:onyourwave"]);
  };
  return <section className={part === "both" ? "grid grid-cols-1 gap-4 md:grid-cols-[minmax(200px,260px)_minmax(0,1fr)]" : "min-w-0"}>
    {part !== "stations" && <div className={cn("flex w-full self-start flex-col justify-between rounded-2xl border border-white/10 glass-surface bg-surface-1 p-5", fullWidth ? "min-h-[240px]" : "aspect-square max-w-[280px]")}>
      <Sparkles size={20} style={{ color: palette.accentText }} />
      <div><h2 style={{ color: palette.accentText }} className="font-syncopate uppercase text-xl font-bold tracking-wider text-text-1">{t("home.myWave")}</h2><p className="mt-2 line-clamp-2 text-sm text-text-2">{wave && track ? `${track.title} — ${track.artist}` : t("home.myWaveDesc")}</p></div>
      <div className="flex items-center justify-between gap-1">
        <div className="flex gap-1">
          {wave && track && <>
            <IconButton aria-label={t("menu.dislikeTrack")} title={t("menu.dislikeTrack")} onClick={() => void usePlayer.getState().dislikeCurrent("track")}><ThumbsDown size={16} /></IconButton>
            <IconButton aria-label={t("menu.like")} title={t("menu.like")} onClick={() => void useLikes.getState().toggle(track)}><Heart size={16} className={liked ? "text-accent" : ""} fill={liked ? "currentColor" : "none"} /></IconButton>
            <IconButton aria-label={t("wave.queueTitle")} title={t("wave.queueTitle")} onClick={() => useQueueDrawer.getState().setOpen(true)}><ListMusic size={16} /></IconButton>
          </>}
        </div>
        <button type="button" aria-label={active ? t("player.pause") : t("player.play")} onClick={play} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-text-1 text-black transition-transform active:scale-95">{active ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
      </div>
    </div>}
    {part !== "wave" && <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-white/10 glass-surface bg-surface-1 p-5">
      {(["mood", "activity", "genre"] as const).map((category) => {
        const choices = visibleStations.filter((station) => station.category === category);
        if (!choices.length) return null;
        return <div key={category} className="border-b border-white/10 pb-2 last:border-b-0 last:pb-0"><h3 className="mb-2 text-sm font-semibold text-text-2">{t(`wave.categories.${category}`)}</h3><div className="flex min-w-0 gap-1.5 overflow-x-auto overscroll-x-contain pb-2">{choices.map((station) => <button key={station.seed} type="button" onClick={() => void usePlayer.getState().startWave([station.seed])} className={cn("shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs transition-colors", wave?.seeds?.[0] === station.seed ? "bg-text-1 text-black" : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1")}>{station.title}</button>)}</div></div>;
      })}
      {error && <div className="text-sm text-text-3">{t("wave.catalogError")}<button type="button" className="ml-2 text-text-1" onClick={() => void load(i18n.language, true)}>{t("common.retry")}</button></div>}
      {!error && !stations.length && <p className="text-sm text-text-3">{t("wave.catalogLoading")}</p>}
      {wave && <div className="mt-auto flex items-center gap-2 border-t border-white/5 pt-3">
        <IconButton aria-label={t("wave.restart")} title={t("wave.restart")} onClick={() => void usePlayer.getState().startWave(wave.seeds)}><RotateCcw size={16} /></IconButton>
        {track?.artistId && <IconButton aria-label={t("menu.dislikeArtist")} title={t("menu.dislikeArtist")} onClick={() => void usePlayer.getState().dislikeCurrent("artist")}><UserX size={16} /></IconButton>}
        <span className="truncate text-xs text-text-3">{stations.find((station) => station.seed === wave.seeds?.[0])?.title ?? t("home.myWave")}</span>
      </div>}
    </div>}
  </section>;
}
