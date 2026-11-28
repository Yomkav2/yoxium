import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Settings2, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useConfig } from "../lib/config";
import { useLibrary } from "../lib/library";
import { homeWidgets, newWidget, useHomeEditor, type HomeWidget } from "../lib/homeWidgets";
import { HomeWidgetContent } from "../components/HomeWidgets";
import { HomeWidgetDialog } from "../components/HomeWidgetDialog";
import { IconButton } from "../components/IconButton";
import { WavePanel } from "../components/WavePanel";
import { cn } from "../lib/format";

export function Home() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const config = useConfig((s) => s.config);
  const update = useConfig((s) => s.update);
  const editing = useHomeEditor((s) => s.open);
  const setEditing = useHomeEditor((s) => s.setOpen);
  const [dialog, setDialog] = useState<HomeWidget | null | undefined>(undefined);
  const widgets = useMemo(() => homeWidgets(config), [config]);
  const waveWidget = useMemo(() => widgets.find((widget) => widget.kind === "wave") ?? newWidget("wave", "home-wave"), [widgets]);
  const welcomeWidgets = widgets.filter((widget) => widget.kind === "welcome");
  const contentWidgets = widgets.filter((widget) => widget.kind !== "wave" && widget.kind !== "welcome");
  const load = useLibrary((s) => s.load);
  const state = useLibrary((s) => s.state);
  const feedKey = widgets.filter((w) => ["liked", "playlists", "chart", "stream", "playlist"].includes(w.kind)).map((w) => `${w.kind}:${w.kind === "chart" ? w.limit : 0}`).sort().join(",");
  useEffect(() => { if (feedKey) void load(); }, [feedKey, load]);
  const save = (next: HomeWidget[]) => update({ homeWidgets: next });
  const move = (index: number, delta: number) => {
    const nextContent = [...contentWidgets];
    const target = index + delta;
    if (target < 0 || target >= nextContent.length) return;
    [nextContent[index], nextContent[target]] = [nextContent[target], nextContent[index]];
    save([waveWidget, ...welcomeWidgets, ...nextContent]);
  };
  const remove = (id: string) => save([waveWidget, ...welcomeWidgets.filter((widget) => widget.id !== id), ...contentWidgets.filter((widget) => widget.id !== id)]);

  return <div className="flex flex-col gap-6 p-4 sm:p-6 fade-in">
    <div className="flex justify-end gap-2">
      {editing && <button type="button" disabled={widgets.length >= 32} onClick={() => setDialog(null)} className="inline-flex items-center gap-2 px-2 py-2 text-xs text-text-2 transition-colors hover:text-accent"><Plus size={15}/>{t("widgets.add")}</button>}
      <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)} className="inline-flex items-center gap-2 px-2 py-2 text-xs text-text-3 transition-colors hover:text-text-1"><Settings2 size={15}/>{t(editing ? "widgets.done" : "widgets.customize")}</button>
    </div>
    {state === "error" && feedKey && <button onClick={() => void load(true)} className="text-left text-xs text-text-3 hover:text-accent">{t("common.error")} · {t("common.retry")}</button>}

    {welcomeWidgets.map((widget) => <section key={widget.id} className="min-w-0">{editing && <div className="mb-2 flex justify-end gap-1"><IconButton aria-label={t("widgets.configure")} onClick={() => setDialog(widget)}><Settings2 size={14}/></IconButton><IconButton aria-label={t("widgets.remove")} onClick={() => remove(widget.id)}><Trash2 size={14}/></IconButton></div>}<HomeWidgetContent widget={widget}/></section>)}
    <section className="relative">
      {editing && <div className="absolute right-1 top-1 z-10 flex items-center gap-1 text-[10px] text-text-3">
        <span className="mr-1">{t("home.myWave")}</span><IconButton aria-label={t("widgets.configure")} title={t("widgets.configure")} onClick={() => setDialog(waveWidget)}><Settings2 size={14}/></IconButton>
      </div>}
      {config.yandexToken ? <WavePanel part="wave" modes={waveWidget.stationModes} fullWidth /> : <div className="flex min-h-52 flex-col items-center justify-center gap-2 border-y border-white/10 py-12 text-center"><h1 className="font-syncopate text-2xl font-bold uppercase tracking-widest text-text-1">{t("home.myWave")}</h1><p className="text-sm text-text-3">{t("home.connectHint")}</p><button type="button" onClick={() => navigate("/settings")} className="px-2 py-1 text-xs text-accent hover:text-text-1">{t("nav.connectYandex")}</button></div>}
    </section>

    {contentWidgets.length > 0 && <div className="grid min-w-0 grid-cols-1 items-start gap-x-6 gap-y-8 md:grid-cols-2">
      {contentWidgets.map((widget, index) => <section key={widget.id} data-widget={widget.id} className={cn("min-w-0", editing && "border-t border-white/10 pt-3", widget.size === "wide" ? "md:col-span-2" : "md:col-span-1")}>
        {editing ? <div className="mb-4 flex items-center gap-1 border-b border-white/10 pb-2"><span className="min-w-0 flex-1 truncate text-xs font-medium text-text-2">{widget.title || t(`widgets.types.${widget.kind}`)}</span><IconButton aria-label={t("widgets.moveUp")} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14}/></IconButton><IconButton aria-label={t("widgets.moveDown")} disabled={index === contentWidgets.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14}/></IconButton><IconButton aria-label={t("widgets.configure")} onClick={() => setDialog(widget)}><Settings2 size={14}/></IconButton><IconButton aria-label={t("widgets.remove")} onClick={() => remove(widget.id)}><Trash2 size={14}/></IconButton></div> : (widget.kind !== "welcome" && (widget.title || !["stations", "liked", "activity", "connection"].includes(widget.kind))) && <h2 className="mb-4 font-syncopate text-sm font-bold uppercase tracking-wider text-text-2">{widget.title || t(`widgets.types.${widget.kind}`)}</h2>}
        <HomeWidgetContent widget={widget}/>
      </section>)}
    </div>}
    {dialog !== undefined && <HomeWidgetDialog key={dialog?.id ?? "new"} widget={dialog} onClose={() => setDialog(undefined)} onSave={(widget) => { const next = dialog ? (widgets.some((item) => item.id === widget.id) ? widgets.map((item) => item.id === widget.id ? widget : item) : [widget, ...widgets]) : [...widgets, widget]; save(next); setDialog(undefined); }}/ >}
  </div>;
}
