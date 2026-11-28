import { canonicalWaveSeed } from "../lib/waveSeeds";
import { Check, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useStations } from "../lib/stations";
import { cn } from "../lib/format";

export function WaveStationSettings({value,onChange}:{value?:string[]|null;onChange?:(value:string[])=>void}={}) {
  const { t, i18n } = useTranslation();
  const token = useConfig((s) => s.config.yandexToken);
  const load = useStations((s) => s.load);
  const error = useStations((s) => s.error);
  useEffect(() => { if(token)void load(i18n.language); },[token,load,i18n.language]);
  const stations = useStations((s) => s.stations);
  const configured = useConfig((s) => s.config.waveModes);
  const selected = value ?? configured;
  const update = useConfig((s) => s.update);
  const [category, setCategory] = useState<"mood" | "activity" | "genre">("mood");
  const [query, setQuery] = useState("");
  const selectedSet = useMemo(() => new Set((selected ?? stations.map((s) => s.seed)).map(canonicalWaveSeed)), [selected, stations]);
  const choices = useMemo(() => stations.filter((s) => s.category === category && s.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [stations, category, query]);
  const change = (seeds: string[], on: boolean) => {
    const next = new Set(selectedSet);
    for (const seed of seeds) { if (on) next.add(canonicalWaveSeed(seed)); else next.delete(canonicalWaveSeed(seed)); }
    if(onChange)onChange([...next]); else update({ waveModes: [...next] });
  };
  return <div className="mt-3 flex min-w-0 flex-col gap-3">
    <div className="flex flex-wrap gap-1.5">{(["mood", "activity", "genre"] as const).map((value) => <button type="button" key={value} onClick={() => setCategory(value)} className={cn("rounded-lg px-3 py-1.5 text-xs transition-colors", category === value ? "bg-text-1 text-black" : "bg-surface-2 text-text-2 hover:bg-surface-3")}>{t(`wave.categories.${value}`)}</button>)}</div>
    <div className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3" /><input aria-label={t("wave.filterStations")} placeholder={t("wave.filterStations")} value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 w-full rounded-lg border border-white/10 bg-surface-2 pl-9 pr-3 text-sm text-text-1 outline-none focus:border-white/20" /></div>
    <div className="flex flex-wrap items-center gap-3 text-xs text-text-3"><span>{t("wave.selectedCount", { count: stations.filter((s) => selectedSet.has(canonicalWaveSeed(s.seed))).length })}</span><button type="button" onClick={() => change(choices.map((s) => s.seed), true)} className="text-text-2 hover:text-text-1">{t("wave.selectAll")}</button><button type="button" onClick={() => change(choices.map((s) => s.seed), false)} className="text-text-2 hover:text-text-1">{t("wave.clearSelection")}</button></div>
    <div role="listbox" aria-label={t(`wave.categories.${category}`)} aria-multiselectable="true" className="max-h-52 overflow-y-auto overscroll-contain rounded-lg border border-white/10 p-1">
      {choices.map((station) => <button type="button" role="option" aria-selected={selectedSet.has(canonicalWaveSeed(station.seed))} key={station.seed} onClick={() => change([station.seed], !selectedSet.has(canonicalWaveSeed(station.seed)))} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-text-2 hover:bg-surface-2 hover:text-text-1"><span className="grid h-4 w-4 shrink-0 place-items-center">{selectedSet.has(canonicalWaveSeed(station.seed)) && <Check size={14} className="text-accent" />}</span><span className="min-w-0 truncate">{station.title}</span></button>)}
      {error && <button type="button" onClick={()=>void load(i18n.language,true)} className="p-3 text-sm text-text-2">{t("wave.catalogError")} · {t("common.retry")}</button>}
      {!error && !choices.length && <p className="p-3 text-sm text-text-3">{t(stations.length ? "common.noResults" : "wave.catalogLoading")}</p>}
    </div>
  </div>;
}
