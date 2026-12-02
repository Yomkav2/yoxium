import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useToast } from "../lib/albums";
import { cn } from "../lib/format";
import { OpenCodeSwitch } from "./OpenCodeSwitch";
import type { Track } from "../lib/types";
import { ChevronDown, Heart } from "lucide-react";
import { ProviderBadge } from "./ProviderBadge";

const favoriteProviders: Track["provider"][] = ["yandex", "soundcloud", "spotify", "deezer", "ytmusic", "vk", "local"];
const providerLabels: Record<Track["provider"], string> = {
  yandex: "Яндекс Музыка", soundcloud: "SoundCloud", spotify: "Spotify", deezer: "Deezer",
  ytmusic: "YouTube Music", vk: "VK Музыка", local: "Локальные файлы",
};

export function FavoriteOpenSettings() {
  const { t } = useTranslation();
  const config = useConfig((s) => s.config);
  const update = useConfig((s) => s.update);
  const [open, setOpen] = useState(false);
  const selected = config.likedDefaultProvider ?? "auto";
  const selectedLabel = selected === "auto" ? t("settings.likedOpenAuto", "Автоматически") : providerLabels[selected];
  return <CardLike>
    <div>
      <p className="text-sm font-medium text-text-1">{t("settings.likedOpenService", "Сервис для любимых треков")}</p>
      <p className="mt-1 text-xs text-text-3">{t("settings.likedOpenServiceHint", "Автоматически откроется последний выбранный сервис или сервис с наибольшим числом треков.")}</p>
    </div>
    <div className="relative w-full sm:w-64">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex h-10 w-full items-center gap-2.5 border-b border-white/15 px-2 text-left text-sm text-text-1 hover:border-white/30">
        {selected === "auto" ? <Heart size={16} className="text-accent"/> : <ProviderBadge provider={selected} className="h-5 w-5"/>}
        <span className="min-w-0 flex-1 truncate">{selectedLabel}</span><ChevronDown size={15} className={`text-text-3 transition-transform ${open ? "rotate-180" : ""}`}/>
      </button>
      {open && <div role="listbox" aria-label={t("settings.likedOpenService", "Сервис для любимых треков")} className="absolute right-0 top-full z-40 mt-1 max-h-72 w-full overflow-y-auto border border-white/10 bg-[#080808] p-1 shadow-2xl">
        <button type="button" role="option" aria-selected={selected === "auto"} onClick={() => { update({ likedDefaultProvider: "auto" }); setOpen(false); }} className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm text-text-2 hover:bg-white/[0.04] hover:text-text-1"><Heart size={16} className="h-5 w-5 shrink-0 text-accent"/>{t("settings.likedOpenAuto", "Автоматически")}</button>
        {favoriteProviders.map((provider) => <button type="button" role="option" aria-selected={selected === provider} key={provider} onClick={() => { update({ likedDefaultProvider: provider }); setOpen(false); }} className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-sm text-text-2 hover:bg-white/[0.04] hover:text-text-1"><ProviderBadge provider={provider} className="h-5 w-5"/>{providerLabels[provider]}</button>)}
      </div>}
    </div>
  </CardLike>;
}

function CardLike({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 border-y border-white/10 py-4 sm:flex-row sm:items-center sm:justify-between">{children}</div>;
}
export function PlayerPositionSettings() {
  const { t } = useTranslation(),
    position = useConfig((s) => s.config.playerBarPosition ?? "bottom"),
    update = useConfig((s) => s.update);
  return (
    <div className="rounded-xl border border-white/10 bg-surface-1 p-4">
      <p className="mb-3 text-sm font-medium">
        {t("settings.playerBarPosition")}
      </p>
      <div className="flex flex-wrap gap-2">
        {(["bottom", "top", "left", "right", "floating"] as const).map(
          (value) => (
            <button
              type="button"
              key={value}
              aria-pressed={position === value}
              onClick={() => update({ playerBarPosition: value })}
              className={cn(
                "rounded-lg px-4 py-2 text-sm transition-colors",
                position === value
                  ? "bg-text-1 text-black"
                  : "bg-surface-2 text-text-2 hover:bg-surface-3",
              )}
            >
              {t(`settings.position.${value}`)}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
export function ZenAppearanceSettings() {
  const { t } = useTranslation(),
    config = useConfig((s) => s.config),
    update = useConfig((s) => s.update),
    input = useRef<HTMLInputElement>(null);
  const custom = config.zenBackgroundMode === "custom";
  const file = (value: File) => {
    if (!value.type.startsWith("image/") || value.size > 10 * 1024 * 1024) {
      useToast.getState().show(t("albums.invalidCover"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string")
        update({ zenCustomBackground: reader.result });
    };
    reader.onerror = () => useToast.getState().show(t("common.error"));
    reader.readAsDataURL(value);
  };
  return (
    <div className="mt-3 flex flex-col gap-4 rounded-xl border border-white/10 bg-surface-1 p-4">
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm">{t("settings.zenOwnBackground")}</span>
        <OpenCodeSwitch
          on={custom}
          onChange={(on) =>
            update({ zenBackgroundMode: on ? "custom" : "inherit" })
          }
        />
      </div>
      {custom && (
        <div className="flex flex-col gap-2">
          <input
            type="file"
            accept="image/*"
            ref={input}
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) file(e.target.files[0]);
              e.target.value = "";
            }}
          />
          {config.zenCustomBackground && (
            <img
              src={config.zenCustomBackground}
              alt=""
              className="h-28 w-full rounded-xl object-cover"
            />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="rounded-lg bg-surface-2 px-4 py-2 text-sm text-text-1"
            >
              {t("settings.zenChooseBackground")}
            </button>
            <button
              type="button"
              onClick={() => update({ zenCustomBackground: null })}
              className="rounded-lg bg-surface-2 px-4 py-2 text-sm text-text-2"
            >
              {t("common.reset")}
            </button>
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm">{t("settings.zenLyricsPosition")}</p>
        <div className="flex flex-wrap gap-2">
          {(["left", "right"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={(config.zenLyricsPosition ?? "left") === value}
              onClick={() => update({ zenLyricsPosition: value })}
              className={cn(
                "rounded-lg px-4 py-2 text-sm",
                (config.zenLyricsPosition ?? "left") === value
                  ? "bg-text-1 text-black"
                  : "bg-surface-2 text-text-2 hover:bg-surface-3",
              )}
            >
              {t(`settings.position.${value}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10 pt-4">
        <div className="mb-2 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm">{t("settings.zenLyricsFontSize", "Размер текста лирики")}</p>
            <p className="mt-1 text-xs text-text-3">{config.zenLyricsFontSize ?? 24}px</p>
          </div>
          <span className="text-lg font-semibold text-text-2" aria-hidden="true">Aa</span>
        </div>
        <input type="range" min={14} max={40} step={1} value={config.zenLyricsFontSize ?? 24} aria-label={t("settings.zenLyricsFontSize", "Размер текста лирики")} onChange={(event) => update({ zenLyricsFontSize: Number(event.target.value) })} className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-3 accent-accent" />
      </div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm">{t("settings.zenProgressiveLyrics")}</p>
          <p className="mt-1 text-xs text-text-3">
            {t("settings.zenProgressiveHint")}
          </p>
        </div>
        <OpenCodeSwitch
          on={config.zenProgressiveLyrics === true}
          onChange={(on) => update({ zenProgressiveLyrics: on })}
        />
      </div>
    </div>
  );
}
