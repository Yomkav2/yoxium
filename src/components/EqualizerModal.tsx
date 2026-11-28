import { useRef, useState } from "react";
import { Headphones, RotateCcw, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { clamp, cn } from "../lib/format";
import {
  EQ_FREQUENCIES,
  EQ_PRESETS,
  applyChannelMode,
  applyEqualizerSettings,
  applySpatialAudio,
} from "../lib/player";
import { useEqualizerModal } from "../lib/equalizerModal";

function OpenCodeSwitch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn(
        "group relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-lg p-0.5 border raised transition-colors duration-200 outline-none",
        "focus-visible:ring-2 focus-visible:ring-white/20",
        on
          ? "border-accent/60 bg-accent/20"
          : "border-white/10 bg-surface-2 hover:bg-surface-3",
      )}
    >
      <span
        className={cn(
          "pointer-events-none block h-5.5 w-5.5 rounded-md raised shadow-sm transition-transform duration-200 ease-out will-change-transform",
          on
            ? "translate-x-5 bg-accent text-white shadow-[0_0_10px_var(--color-accent-glow,rgba(225,45,45,0.4))]"
            : "translate-x-0 bg-surface-3 border border-white/10 group-hover:bg-elevated",
        )}
      />
    </button>
  );
}

interface VerticalSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (val: number) => void;
  isGlass?: boolean;
}

function VerticalSlider({
  value,
  min = -12,
  max = 12,
  step = 1,
  onChange,
  isGlass = false,
}: VerticalSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const trackLineRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);

  const ratio = clamp((value - min) / (max - min), 0, 1);
  const percent = ratio * 100;

  const updateFromPointer = (clientY: number) => {
    const el = trackLineRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rawRatio = (rect.bottom - clientY) / rect.height;
    const clampedRatio = clamp(rawRatio, 0, 1);
    const rawVal = min + clampedRatio * (max - min);
    const stepped = Math.round(rawVal / step) * step;
    onChange(clamp(stepped, min, max));
  };

  return (
    <div
      ref={trackRef}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        setDrag(true);
        updateFromPointer(e.clientY);
      }}
      onPointerMove={(e) => {
        if (drag) updateFromPointer(e.clientY);
      }}
      onPointerUp={(e) => {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {}
        setDrag(false);
      }}
      onPointerCancel={(e) => {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {}
        setDrag(false);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(0);
      }}
      onWheel={(e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? step : -step;
        onChange(clamp(value + delta, min, max));
      }}
      className={cn(
        "relative flex h-36 w-11 cursor-pointer touch-none select-none flex-col items-center justify-center rounded-xl p-2 transition-all",
        isGlass
          ? "bg-surface-2/40 border border-white/10 hover:border-white/20"
          : "bg-surface-1 border border-white/10 hover:border-white/20",
        drag && "border-accent/50 shadow-[0_0_12px_var(--color-accent-glow,rgba(225,45,45,0.25))]",
      )}
    >
      {/* Central interactive track area */}
      <div ref={trackLineRef} className="relative flex h-28 w-full items-center justify-center">
        {/* Track bar */}
        <div className="relative h-full w-1.5 rounded-full bg-surface-3 overflow-hidden">
          {/* Zero line indicator (center) */}
          <div className="absolute top-1/2 left-0 right-0 h-[2px] -translate-y-1/2 bg-white/35 z-10" />

          {/* Dynamic boost fill from center (0 dB) upwards */}
          {value > 0 && (
            <div
              className="absolute left-0 right-0 bg-accent transition-all duration-75"
              style={{
                bottom: "50%",
                height: `${(ratio - 0.5) * 100}%`,
              }}
            />
          )}

          {/* Dynamic cut fill from center (0 dB) downwards */}
          {value < 0 && (
            <div
              className="absolute left-0 right-0 bg-text-3 transition-all duration-75"
              style={{
                bottom: `${percent}%`,
                height: `${(0.5 - ratio) * 100}%`,
              }}
            />
          )}
        </div>

        {/* Draggable thumb handle */}
        <div
          className={cn(
            "pointer-events-none absolute left-1/2 h-4 w-4 -translate-x-1/2 translate-y-1/2 rounded-full border border-white/20 bg-white shadow-md transition-transform duration-75",
            drag && "scale-125 bg-accent border-accent/40 shadow-[0_0_12px_var(--color-accent-glow,rgba(225,45,45,0.5))]",
          )}
          style={{
            bottom: `${percent}%`,
          }}
        />
      </div>
    </div>
  );
}

const FREQ_LABELS = ["60 Hz", "250 Hz", "1 kHz", "4 kHz", "12 kHz"];
const FREQ_ROLES = ["Sub-Bass", "Bass", "Mid", "Treble", "Air"];

export function EqualizerModal() {
  const { t } = useTranslation();
  const { open, setOpen } = useEqualizerModal();
  const config = useConfig((s) => s.config);
  const updateConfig = useConfig((s) => s.update);

  const enabled = config.equalizerEnabled ?? false;
  const currentPreset = config.equalizerPreset ?? "flat";
  const bands = config.equalizerBands ?? [0, 0, 0, 0, 0];
  const channelMode = config.equalizerChannelMode ?? "both";
  const spatialAudio = config.spatialAudioEnabled ?? false;
  const spatialWidth = config.spatialAudioWidth ?? 0.7;
  const spatialBass = config.spatialAudioBass ?? 0.6;
  const bgStyle = config.bgStyle ?? "default";
  const isGlass = bgStyle === "glass";

  if (!open) return null;

  const handleToggle = (val: boolean) => {
    updateConfig({ equalizerEnabled: val });
    applyEqualizerSettings(val, bands);
  };

  const handleSelectPreset = (presetKey: string) => {
    const presetBands = EQ_PRESETS[presetKey] ?? [0, 0, 0, 0, 0];
    updateConfig({
      equalizerEnabled: true,
      equalizerPreset: presetKey,
      equalizerBands: presetBands,
    });
    applyEqualizerSettings(true, presetBands);
  };

  const handleBandChange = (index: number, valueDb: number) => {
    const newBands = [...bands];
    newBands[index] = valueDb;
    updateConfig({
      equalizerEnabled: true,
      equalizerPreset: "custom",
      equalizerBands: newBands,
    });
    applyEqualizerSettings(true, newBands);
  };

  const handleChannelChange = (mode: "both" | "left" | "right") => {
    updateConfig({ equalizerChannelMode: mode });
    applyChannelMode(mode);
  };

  const handleSpatialToggle = (val: boolean) => {
    updateConfig({ spatialAudioEnabled: val });
    applySpatialAudio(val, spatialWidth, spatialBass);
  };

  const handleSpatialWidthChange = (val: number) => {
    updateConfig({ spatialAudioWidth: val });
    applySpatialAudio(spatialAudio, val, spatialBass);
  };

  const handleSpatialBassChange = (val: number) => {
    updateConfig({ spatialAudioBass: val });
    applySpatialAudio(spatialAudio, spatialWidth, val);
  };

  const handleReset = () => {
    handleSelectPreset("flat");
  };

  return (
    <div
      className={cn(
        "dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4",
      )}
      onClick={() => setOpen(false)}
    >
      <div
        className={cn(
          "relative flex w-full max-w-lg max-h-[92vh] overflow-y-auto flex-col rounded-2xl border border-white/10 p-6 shadow-2xl fade-in transition-colors",
          "dialog-surface",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-surface-2 border border-white/10 text-white">
              <SlidersHorizontal size={20} className="text-accent" />
            </div>
            <div>
              <h2 className="font-syncopate text-base font-bold uppercase tracking-wider text-text-1">
                {t("eq.title", "EQUALIZER")}
              </h2>
              <p className="text-xs text-text-3">
                {t("eq.subtitle", "5-Band WebAudio DSP Sound Enhancement")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <OpenCodeSwitch on={enabled} onChange={handleToggle} />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white transition-colors border border-white/10 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="pt-4 pb-2">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-3">
              {t("eq.presets", "Presets")}
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1 text-[11px] font-semibold text-text-3 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>{t("eq.reset", "Reset")}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {Object.keys(EQ_PRESETS).map((key) => {
              const active = currentPreset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPreset(key)}
                  className={cn(
                    "h-7 rounded-lg px-2.5 text-xs font-semibold raised transition-colors capitalize cursor-pointer",
                    active
                      ? "bg-text-1 text-black font-bold"
                      : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1",
                  )}
                >
                  {t(`eq.preset_${key}`, key)}
                </button>
              );
            })}
            {currentPreset === "custom" && (
              <span className="h-7 rounded-lg px-2.5 text-xs font-semibold raised bg-accent/20 text-accent border border-accent/40 flex items-center">
                {t("eq.custom", "Custom")}
              </span>
            )}
          </div>
        </div>

        {/* Frequency Sliders */}
        <div className={cn("grid grid-cols-5 gap-3 pt-3 pb-3 transition-opacity", !enabled && "opacity-60")}>
          {EQ_FREQUENCIES.map((_, i) => {
            const gain = bands[i] ?? 0;
            return (
              <div key={i} className="flex flex-col items-center gap-2">
                <span className={cn("text-[11px] tabular-nums font-semibold", gain !== 0 ? "text-accent" : "text-text-2")}>
                  {gain > 0 ? `+${gain}` : gain} dB
                </span>

                <VerticalSlider
                  value={gain}
                  min={-12}
                  max={12}
                  step={1}
                  onChange={(val) => handleBandChange(i, val)}
                  isGlass={isGlass}
                />

                <div className="text-center select-none">
                  <p className="text-[11px] font-bold text-text-1">{FREQ_LABELS[i]}</p>
                  <p className="text-[9px] text-text-3 uppercase tracking-wider">{FREQ_ROLES[i]}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Output Channel Routing */}
        <div className="mt-1 flex items-center justify-between rounded-xl border border-white/10 bg-surface-1/70 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <Headphones size={15} className="text-text-3" />
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-text-1">{t("eq.channels", "Каналы")}</span>
              <span className="text-[10px] text-text-3">{t("eq.channelsDesc", "Вывод звука в наушниках или динамиках")}</span>
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-surface-2/80 p-0.5 border border-white/5">
            <button
              type="button"
              onClick={() => handleChannelChange("left")}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                channelMode === "left"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-2 hover:text-text-1 hover:bg-white/5",
              )}
            >
              {t("eq.channelLeft", "В левом")}
            </button>
            <button
              type="button"
              onClick={() => handleChannelChange("both")}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                channelMode === "both"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-2 hover:text-text-1 hover:bg-white/5",
              )}
            >
              {t("eq.channelBoth", "В двух")}
            </button>
            <button
              type="button"
              onClick={() => handleChannelChange("right")}
              className={cn(
                "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                channelMode === "right"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-2 hover:text-text-1 hover:bg-white/5",
              )}
            >
              {t("eq.channelRight", "В правом")}
            </button>
          </div>
        </div>

        {/* 3D Juicy Sound */}
        <div className="mt-2.5 flex flex-col gap-2 rounded-xl border border-white/10 bg-surface-1/70 p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sparkles size={16} className={cn(spatialAudio ? "text-accent" : "text-text-3")} />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-text-1">
                    {t("eq.spatialAudio", "3D Сочный звук")}
                  </span>
                  {spatialAudio && (
                    <span className="rounded bg-accent/20 px-1 py-0.2 text-[9px] font-bold text-accent uppercase tracking-wider border border-accent/30">
                      3D
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-text-3">
                  {t("eq.spatialAudioDesc", "Объёмная сцена, глубокий сочный бас и кристальный эффект присутствия")}
                </p>
              </div>
            </div>
            <OpenCodeSwitch on={spatialAudio} onChange={handleSpatialToggle} />
          </div>

          {spatialAudio && (
            <div className="mt-1 grid grid-cols-2 gap-3 pt-2 border-t border-white/5 fade-in">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-text-3 font-medium">{t("eq.spatialWidth", "Объём 3D")}</span>
                  <span className="font-semibold tabular-nums text-accent">{Math.round(spatialWidth * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={spatialWidth}
                  onChange={(e) => handleSpatialWidthChange(parseFloat(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-text-3 font-medium">{t("eq.spatialBass", "Сочность баса")}</span>
                  <span className="font-semibold tabular-nums text-accent">{Math.round(spatialBass * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={spatialBass}
                  onChange={(e) => handleSpatialBassChange(parseFloat(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent outline-none"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
