import { HardDrive } from "lucide-react";
import deezerIcon from "../assets/deezer-mark.svg";
import spotifyIcon from "../assets/spotify-mark.svg";
import soundcloudIcon from "../assets/soundcloud-logo-icon.webp";
import vkMusicIcon from "../assets/vk-music-mark.svg";
import yandexIcon from "../assets/yandex-music.webp";
import youtubeMusicIcon from "../assets/ytmusic-mark.svg";
import { cn } from "../lib/format";
import type { Track } from "../lib/types";

const labels: Record<Track["provider"], string> = {
  yandex: "Yandex Music",
  soundcloud: "SoundCloud",
  spotify: "Spotify",
  deezer: "Deezer",
  ytmusic: "YouTube Music",
  vk: "VK Music",
  local: "Local Audio",
};

/** Provider mark. Logos keep their original aspect ratio; Yandex has transparent padding in its source file. */
export function ProviderBadge({ provider, className }: { provider: Track["provider"]; className?: string }) {
  if (provider === "local") {
    return <span title={labels.local} className={cn("grid h-4 w-4 shrink-0 place-items-center text-text-3", className)}><HardDrive size={12} strokeWidth={1.8}/></span>;
  }
  const src = provider === "yandex" ? yandexIcon
    : provider === "soundcloud" ? soundcloudIcon
    : provider === "spotify" ? spotifyIcon
    : provider === "deezer" ? deezerIcon
    : provider === "ytmusic" ? youtubeMusicIcon
    : vkMusicIcon;
  const base = provider === "yandex" ? "h-6 w-6" : provider === "vk" ? "h-5 w-5 rounded-md" : "h-4 w-4 rounded-full";
  return <img src={src} alt={labels[provider]} title={labels[provider]} draggable={false} className={cn("shrink-0 object-contain", base, className)}/>;
}
