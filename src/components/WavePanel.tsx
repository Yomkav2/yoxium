import { canonicalWaveSeed } from "../lib/waveSeeds";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Heart, ListMusic, Pause, Play, Repeat1, RotateCcw, SkipBack, SkipForward, Sparkles, ThumbsDown } from "lucide-react";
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

export function WavePanel({ part = "both", modes, fullWidth = false }: { part?: "both" | "wave" | "stations"; modes?: string[] | null; fullWidth?: boolean }) {
  const { t, i18n } = useTranslation();
  const stations = useStations((s) => s.stations);
  const error = useStations((s) => s.error);
  const load = useStations((s) => s.load);
  const config = useConfig((s) => s.config);
  const wave = usePlayer((s) => s.wave);
  const playing = usePlayer((s) => s.playing);
  const loop = usePlayer((s) => s.loop);
  const track = usePlayer((s) => currentTrack(s));
  const liked = useLikes((s) => Boolean(s.loaded && track && s.isLiked(track)));
  const [dislikeOpen, setDislikeOpen] = useState(false);
  useEffect(() => { if (config.yandexToken) void load(i18n.language); }, [load, i18n.language, config.yandexToken]);
  useEffect(() => {
    if (!dislikeOpen) return;
    const close = (event: PointerEvent) => { if (!(event.target as Element)?.closest?.("[data-wave-dislike]")) setDislikeOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setDislikeOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
  }, [dislikeOpen]);
  const visibleStations = useMemo(() => {
    const selection = modes ?? config.waveModes;
    const selected = selection ? new Set(selection.map(canonicalWaveSeed)) : null;
    return stations.filter((station) => !selected || selected.has(canonicalWaveSeed(station.seed)));
  }, [stations, config.waveModes, modes]);
  const isWave = Boolean(wave);
  const togglePlay = () => {
    if (isWave) usePlayer.getState().toggle();
    else void usePlayer.getState().startWave(["user:onyourwave"]);
  };
  const restartWave = () => void usePlayer.getState().startWave(wave?.seeds?.length ? wave.seeds : ["user:onyourwave"]);
  const toggleRepeat = () => usePlayer.setState({ loop: loop === "one" ? "off" : "one" });

  return <section className={part === "both" ? "grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)]" : "min-w-0"}>
    {part !== "stations" && <div className={cn("relative flex w-full flex-col items-center border-y border-white/10 px-4 py-8 text-center sm:px-8 sm:py-10", fullWidth && "min-h-[300px]")}>
      <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.24em] text-accent"><Sparkles size={13}/>{t("home.waveBadge", "Personal radio")}</div>
      <h1 className="font-syncopate uppercase text-2xl font-extrabold tracking-[.14em] text-accent sm:text-4xl">{t("home.myWave")}</h1>
      <p className="mt-2 max-w-xl text-sm text-text-3">{t("home.myWaveDesc")}</p>
      {track && isWave ? <div className="mt-5 flex min-w-0 max-w-full items-center justify-center gap-2 text-sm sm:text-base">
        <ProviderBadge provider={track.provider} className="h-4 w-4" />
        <span className="max-w-[min(68vw,34rem)] truncate font-medium text-text-1">{track.title}<span className="text-text-3"> · {track.artist}</span></span>
        <CopyTrackTitleButton track={track} alwaysVisible />
      </div> : null}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-1 sm:gap-2">
        <IconButton aria-label={t("player.previous")} title={t("player.previous")} disabled={!track} onClick={() => usePlayer.getState().prev()}><SkipBack size={18}/></IconButton>
        <button type="button" aria-label={playing ? t("player.pause") : t("player.play")} title={playing ? t("player.pause") : t("player.play")} onClick={togglePlay} className="grid h-12 w-12 place-items-center rounded-md bg-accent text-white transition-colors hover:bg-accent-strong active:scale-95">
          {playing ? <Pause size={20} fill="currentColor" strokeWidth={0}/> : <Play size={20} fill="currentColor" strokeWidth={0}/>}
        </button>
        <IconButton aria-label={t("player.next")} title={t("player.next")} disabled={!track} onClick={() => usePlayer.getState().next()}><SkipForward size={18}/></IconButton>
        <IconButton aria-label={loop === "one" ? t("player.loopOne") : t("wave.repeatTrack", "Repeat track")} title={loop === "one" ? t("player.loopOne") : t("wave.repeatTrack", "Repeat track")} active={loop === "one"} onClick={toggleRepeat}><Repeat1 size={18}/></IconButton>
        <IconButton aria-label={t("wave.restart")} title={t("wave.restart")} onClick={restartWave}><RotateCcw size={17}/></IconButton>
        <IconButton aria-label={t("wave.queueTitle")} title={t("wave.queueTitle")} onClick={() => useQueueDrawer.getState().setOpen(true)}><ListMusic size={18}/></IconButton>
        {track && <>
          <IconButton aria-label={liked ? t("menu.unlike") : t("menu.like")} title={liked ? t("menu.unlike") : t("menu.like")} active={liked} onClick={() => void useLikes.getState().toggle(track)}><Heart size={17} fill={liked ? "currentColor" : "none"}/></IconButton>
          <div className="relative" data-wave-dislike>
            <IconButton aria-label={t("menu.dislikeTrack")} title={t("menu.dislikeTrack")} onClick={() => setDislikeOpen((value) => !value)}><span className="flex items-center gap-0.5"><ThumbsDown size={17}/><ChevronDown size={11}/></span></IconButton>
            {dislikeOpen && <div role="menu" className="floating-surface absolute left-1/2 top-full z-30 mt-2 w-48 -translate-x-1/2 border border-white/10 p-1 text-left shadow-xl">
              <button type="button" role="menuitem" onClick={() => { void usePlayer.getState().dislikeCurrent("track"); setDislikeOpen(false); }} className="w-full px-3 py-2 text-xs text-text-2 hover:text-accent">{t("menu.dislikeTrack")}</button>
              <button type="button" role="menuitem" disabled={!track.artistId} onClick={() => { void usePlayer.getState().dislikeCurrent("artist"); setDislikeOpen(false); }} className="w-full px-3 py-2 text-left text-xs text-text-2 hover:text-accent disabled:opacity-40">{t("menu.dislikeArtist")}</button>
            </div>}
          </div>
        </>}
      </div>
      <span className="mt-3 text-[11px] text-text-3">{stations.find((station) => station.seed === wave?.seeds?.[0])?.title ?? (isWave ? t("home.playingWave") : t("home.myWaveDesc"))}</span>
    </div>}
    {part !== "wave" && <div className="flex min-w-0 flex-col gap-4 pt-2">
      {visibleStations.map((station) => <button key={station.seed} type="button" onClick={() => void usePlayer.getState().startWave([station.seed])} className={cn("flex items-center gap-3 border-b border-white/[0.06] py-3 text-left transition-colors hover:text-accent", wave?.seeds?.[0] === station.seed ? "text-accent" : "text-text-2")}>
        <span className="w-24 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-text-3">{t(`wave.categories.${station.category}`)}</span><span className="min-w-0 flex-1 truncate text-sm">{station.title}</span>
      </button>)}
      {error && <div className="text-sm text-text-3">{t("wave.catalogError")}<button type="button" className="ml-2 text-text-1 hover:text-accent" onClick={() => void load(i18n.language, true)}>{t("common.retry")}</button></div>}
      {!error && !stations.length && <p className="text-sm text-text-3">{t("wave.catalogLoading")}</p>}
    </div>}
  </section>;
}
