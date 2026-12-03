import { canonicalWaveSeed } from "../lib/waveSeeds";
import { useEffect, useMemo, useState } from "react";
import { Heart, ListMusic, Pause, Play, Repeat1, RotateCcw, SkipBack, SkipForward, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useStations } from "../lib/stations";
import { currentTrack, usePlayer } from "../lib/player";
import { useLikes } from "../lib/likes";
import { useQueueDrawer } from "../lib/queueDrawer";
import { IconButton } from "./IconButton";
import { cn } from "../lib/format";
import { ProviderBadge } from "./ProviderBadge";
import { CopyTrackTitleButton } from "./CopyTrackTitleButton";
import { DislikeMenuButton } from "./DislikeMenuButton";

export function WavePanel({ part = "both", modes, fullWidth = false }: { part?: "both" | "wave" | "stations"; modes?: string[] | null; fullWidth?: boolean }) {
  const { t, i18n } = useTranslation();
  const stations = useStations((s) => s.stations);
  const error = useStations((s) => s.error);
  const load = useStations((s) => s.load);
  const config = useConfig((s) => s.config);
  const wave = usePlayer((s) => s.wave);
  const playing = usePlayer((s) => s.playing);
  const loop = usePlayer((s) => s.loop);
  const current = usePlayer((s) => currentTrack(s));
  const track = wave ? current : null;
  const liked = useLikes((s) => Boolean(track && (track.liked || s.isLiked(track))));
  const [showMoreStations, setShowMoreStations] = useState(false);
  useEffect(() => { if (config.yandexToken) void load(i18n.language); }, [load, i18n.language, config.yandexToken]);
  const visibleStations = useMemo(() => {
    const selection = modes ?? config.waveModes;
    const selected = selection ? new Set(selection.map(canonicalWaveSeed)) : null;
    return stations.filter((station) => !selected || selected.has(canonicalWaveSeed(station.seed)));
  }, [stations, config.waveModes, modes]);
  const isWave = Boolean(wave);
  const togglePlay = () => isWave ? usePlayer.getState().toggle() : void usePlayer.getState().startWave(["user:onyourwave"]);
  const restartWave = () => void usePlayer.getState().startWave(wave?.seeds?.length ? wave.seeds : ["user:onyourwave"]);
  const toggleRepeat = () => usePlayer.setState({ loop: loop === "one" ? "off" : "one" });

  return <section className={part === "both" ? "grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)]" : "min-w-0"}>
    {part !== "stations" && <div className={cn("relative flex w-full flex-col items-center border-y border-white/10 px-4 py-8 text-center sm:px-8 sm:py-10", fullWidth && "min-h-[300px]")}>
      <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.24em] text-accent"><Sparkles size={13}/>{t("home.waveBadge", "Personal radio")}</div>
      <h1 className="font-syncopate uppercase text-2xl font-extrabold tracking-[.14em] text-accent sm:text-4xl">{t("home.myWave")}</h1>
      {track && isWave ? <div className="mt-5 flex min-w-0 max-w-full items-center justify-center gap-2 text-sm sm:text-base">
        <ProviderBadge provider={track.provider} className="h-4 w-4" />
        <span className="max-w-[min(68vw,34rem)] truncate font-medium text-text-1">{track.title}<span className="text-text-3"> · {track.artist}</span></span>
        {liked && <Heart size={14} fill="currentColor" className="shrink-0 text-accent" aria-label={t("menu.unlike", "Liked")} />}
        <CopyTrackTitleButton track={track} alwaysVisible />
      </div> : null}
      <div className="mt-6 grid w-full max-w-3xl grid-cols-[1fr_auto_1fr] items-center">
        <div className="flex items-center justify-end gap-1 sm:gap-2 pr-2 sm:pr-4">
          <IconButton aria-label={loop === "one" ? t("player.loopOne") : t("wave.repeatTrack", "Repeat track")} title={loop === "one" ? t("player.loopOne") : t("wave.repeatTrack", "Repeat track")} active={loop === "one"} onClick={toggleRepeat}><Repeat1 size={17}/></IconButton>
          <IconButton aria-label={t("wave.restart")} title={t("wave.restart")} onClick={restartWave}><RotateCcw size={17}/></IconButton>
        </div>
        <div className="flex items-center justify-center gap-1 sm:gap-2">
          <IconButton aria-label={t("player.previous")} title={t("player.previous")} disabled={!track} onClick={() => usePlayer.getState().prev()}><SkipBack size={17} fill="currentColor" strokeWidth={0}/></IconButton>
          <button type="button" aria-label={isWave && playing ? t("player.pause") : t("player.play")} title={isWave && playing ? t("player.pause") : t("player.play")} onClick={togglePlay} className="grid h-9 w-9 place-items-center text-text-2 transition-colors hover:text-text-1 active:scale-95">
            {isWave && playing ? <Pause size={17} fill="currentColor" strokeWidth={0}/> : <Play size={17} fill="currentColor" strokeWidth={0}/>}
          </button>
          <IconButton aria-label={t("player.next")} title={t("player.next")} disabled={!track} onClick={() => usePlayer.getState().next()}><SkipForward size={17} fill="currentColor" strokeWidth={0}/></IconButton>
        </div>
        <div className="flex items-center justify-start gap-1 sm:gap-2 pl-2 sm:pl-4">
          <IconButton aria-label={t("wave.queueTitle")} title={t("wave.queueTitle")} onClick={() => useQueueDrawer.getState().setOpen(true)}><ListMusic size={17}/></IconButton>
          {track && <>
            <IconButton aria-label={liked ? t("menu.unlike") : t("menu.like")} title={liked ? t("menu.unlike") : t("menu.like")} active={liked} onClick={() => void useLikes.getState().toggle(track)}><Heart size={17} fill={liked ? "currentColor" : "none"}/></IconButton>
            <DislikeMenuButton track={track} className="px-2" iconSize={17}/>
          </>}
        </div>
      </div>
      <span className="mt-3 text-[11px] text-text-3">{stations.find((station) => station.seed === wave?.seeds?.[0])?.title ?? (isWave ? t("home.playingWave") : "")}</span>
    </div>}
    {part !== "wave" && <div className="flex min-w-0 flex-col gap-4 pt-2">
      {visibleStations.slice(0, showMoreStations ? undefined : 8).map((station) => <button key={station.seed} type="button" onClick={() => void usePlayer.getState().startWave([station.seed])} className={cn("flex items-center gap-3 border-b border-white/[0.06] py-2 text-left transition-colors hover:text-accent", wave?.seeds?.[0] === station.seed ? "text-accent" : "text-text-2")}>
        <span className="w-24 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-text-3">{t(`wave.categories.${station.category}`)}</span><span className="min-w-0 flex-1 truncate text-sm">{station.title}</span>
      </button>)}
      {visibleStations.length > 8 && <button type="button" onClick={() => setShowMoreStations(value => !value)} className="self-start px-1 py-2 text-xs text-text-3 transition-colors hover:text-text-1">{showMoreStations ? t("common.showLess", "Show less") : t("common.showMore", "Show more")} · {visibleStations.length}</button>}
      {error && <div className="text-sm text-text-3">{t("wave.catalogError")}<button type="button" className="ml-2 text-text-1 hover:text-accent" onClick={() => void load(i18n.language, true)}>{t("common.retry")}</button></div>}
      {!error && !stations.length && <p className="text-sm text-text-3">{t("wave.catalogLoading")}</p>}
    </div>}
  </section>;
}
