import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useConfig } from "../lib/config";
import { useToast } from "../lib/albums";
import { cn } from "../lib/format";
import { OpenCodeSwitch } from "./OpenCodeSwitch";
import type { Track } from "../lib/types";

const favoriteProviders: Track["provider"][] = ["yandex", "soundcloud", "spotify", "deezer", "ytmusic", "vk", "local"];
const providerLabels: Record<Track["provider"], string> = {
  yandex: "Яндекс Музыка", soundcloud: "SoundCloud", spotify: "Spotify", deezer: "Deezer",
  ytmusic: "YouTube Music", vk: "VK Музыка", local: "Локальные файлы",
};

export function FavoriteOpenSettings() {
  const { t } = useTranslation();
  const config = useConfig((s) => s.config);
  const update = useConfig((s) => s.update);
  return <CardLike>
    <div>
      <p className="text-sm font-medium text-text-1">{t("settings.likedOpenService", "Сервис для любимых треков")}</p>
      <p className="mt-1 text-xs text-text-3">{t("settings.likedOpenServiceHint", "Автоматически откроется последний выбранный сервис или сервис с наибольшим числом треков.")}</p>
    </div>
    <select aria-label={t("settings.likedOpenService", "Сервис для любимых треков")} value={config.likedDefaultProvider ?? "auto"} onChange={(event) => update({ likedDefaultProvider: event.target.value as NonNullable<typeof config.likedDefaultProvider> })} className="min-w-48 border border-white/10 bg-black px-3 py-2 text-sm text-text-1">
      <option value="auto">{t("settings.likedOpenAuto", "Автоматически")}</option>
      {favoriteProviders.map((provider) => <option key={provider} value={provider}>{providerLabels[provider]}</option>)}
    </select>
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
        <input type="range" min={14} max={40} step={1} value={config.zenLyricsFontSize ?? 24} aria-label={t("settings.zenLyricsFontSize", "Размер текста лирики")} onChange={(event) => update({ zenLyricsFontSize: Number(event.target.value) })} className="w-full accent-accent" />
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
