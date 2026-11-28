import { HardDrive } from "lucide-react";
import yandexIcon from "../assets/yandex-music.webp";
import scIcon from "../assets/soundcloud-logo-icon.webp";
import { cn } from "../lib/format";
import type { Track } from "../lib/types";

/** Provider badge with the brand logo. */
export function ProviderBadge({
  provider,
  className,
}: {
  provider: Track["provider"];
  className?: string;
}) {
  if (provider === "spotify") {
    return (
      <span
        title="Spotify"
        className={cn(
          "grid h-4 w-4 shrink-0 place-items-center rounded bg-[#1db954] text-black",
          className,
        )}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3">
          <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.495 17.297c-.216.353-.674.466-1.027.25-2.815-1.72-6.358-2.109-10.533-1.155-.403.092-.803-.16-.895-.563-.092-.403.16-.803.563-.895 4.571-1.045 8.492-.596 11.642 1.336.353.216.466.674.25 1.027zm1.464-3.256c-.272.442-.85.582-1.292.31-3.222-1.98-8.134-2.553-11.944-1.396-.498.151-1.027-.134-1.178-.632-.151-.498.134-1.027.632-1.178 4.356-1.322 9.774-.682 13.472 1.594.442.272.582.85.31 1.292zm.126-3.41c-3.864-2.294-10.24-2.506-13.93-1.385-.593.18-1.222-.16-1.402-.753-.18-.593.16-1.222.753-1.402 4.238-1.286 11.284-1.038 15.728 1.599.533.316.708 1.011.392 1.544-.316.533-1.011.708-1.541.397z" />
        </svg>
      </span>
    );
  }

  if (provider === "deezer") {
    return (
      <span
        title="Deezer"
        className={cn(
          "grid h-4 w-4 shrink-0 place-items-center rounded bg-[#a238ff] text-white",
          className,
        )}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-2.5 w-2.5">
          <path d="M0 16.48h3.91V21H0v-4.52zm5.03 0h3.91V21H5.03v-4.52zm5.03 0h3.91V21h-3.91v-4.52zm5.03-5.26h3.91V21H15.1v-9.78zm5.03-5.26h3.91V21h-3.91V5.96zM10.06 11.22h3.91v4.22h-3.91v-4.22zm-5.03 0h3.91v4.22H5.03v-4.22zM15.1 5.96h3.91v4.22H15.1V5.96z" />
        </svg>
      </span>
    );
  }

  if (provider === "ytmusic") {
    return (
      <span
        title="YouTube Music"
        className={cn(
          "grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#ff0000] text-white",
          className,
        )}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-2.5 w-2.5">
          <path d="M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm-2.4-10.656v7.104l6-3.552-6-3.552z" />
        </svg>
      </span>
    );
  }

  if (provider === "vk") {
    return (
      <span
        title="VK Music"
        className={cn(
          "grid h-4 w-4 shrink-0 place-items-center rounded bg-[#0077ff] text-white",
          className,
        )}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-2.5 w-2.5">
          <path d="M13.162 18.994c.609 0 .858-.406.851-.915-.072-1.785.748-2.531 1.637-2.531.815 0 1.258.463 1.834 1.139.773.914 1.488 2.062 2.766 2.253.251.037.49.054.721.054h2.155c.783 0 1.259-.441 1.051-1.229-.395-1.503-2.185-3.344-3.056-4.225-.436-.441-.497-.665-.018-1.325.074-.102 1.542-2.156 1.83-3.484.148-.686-.145-1.127-.887-1.127h-2.222c-.595 0-.853.303-1.011.666-.271.624-1.554 3.336-2.19 4.103-.314.378-.49.529-.728.529-.187 0-.361-.137-.361-.645V8.125c0-.662-.187-.961-.715-.961H11.23c-.416 0-.666.309-.666.602 0 .626.936.771 1.032 2.534v3.136c0 .686-.124.811-.397.811-.728 0-2.5-2.651-3.551-5.69-.247-.714-.495-.992-1.164-.992H4.278c-.704 0-.845.331-.845.693 0 .649.832 3.864 3.872 8.121 2.025 2.842 4.872 4.385 7.457 4.385z" />
        </svg>
      </span>
    );
  }

  if (provider === "local") {
    return (
      <span
        title="Local Audio"
        className={cn(
          "grid h-4 w-4 shrink-0 place-items-center rounded bg-surface-3 text-text-2 border border-white/10",
          className,
        )}
      >
        <HardDrive size={10} strokeWidth={2} />
      </span>
    );
  }

  return (
    <img
      src={provider === "soundcloud" ? scIcon : yandexIcon}
      alt={provider === "soundcloud" ? "SoundCloud" : "Yandex Music"}
      title={provider === "soundcloud" ? "SoundCloud" : "Yandex Music"}
      draggable={false}
      className={cn("h-4 w-4 shrink-0 rounded object-contain", className)}
    />
  );
}
