import { Heart, Pause, Play, SkipForward } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/format";
import { useLikes } from "../lib/likes";
import { currentTrack, usePlayer } from "../lib/player";
import { Cover } from "./Cover";
import { ProviderBadge } from "./ProviderBadge";

export function MobilePlayerBar() {
  const { t } = useTranslation();
  const s = usePlayer();
  const track = currentTrack(s);
  const liked = useLikes((store) => Boolean(store.loaded && track && store.isLiked(track)));
  const toggleLike = useLikes((store) => store.toggle);

  if (!track) return null;

  const progressPercent = s.duration > 0 ? Math.min(100, Math.max(0, (s.position / s.duration) * 100)) : 0;

  return (
    <div
      aria-label="Mobile Mini Player"
      className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+80px)] inset-x-2 z-40 mx-auto max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[#151515]/95 backdrop-blur-xl"
    >
      {/* Top mini progress bar */}
      <div className="relative h-0.5 w-full bg-white/10">
        <div
          className="h-full bg-accent"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="flex h-[60px] items-center justify-between gap-3 px-2.5">
        {/* Left: Tap to open full player / ZenMode */}
        <button
          type="button"
          onClick={() => s.setZen(true)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none cursor-pointer"
        >
          <div className="relative shrink-0">
            <Cover src={track.cover} size={40} track={track} rounded="rounded-xl" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-text-1">{track.title}</div>
            <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-text-2">
              <span className="truncate">{track.artist}</span>
              <ProviderBadge provider={track.provider} />
            </div>
          </div>
        </button>

        {/* Right controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={liked ? t("menu.unlike") : t("menu.like")}
            onClick={() => void toggleLike(track)}
            className="grid h-11 w-11 place-items-center rounded-full text-text-3 hover:text-text-1 transition-colors active:scale-90"
          >
            <Heart
              size={18}
              fill={liked ? "currentColor" : "none"}
              strokeWidth={liked ? 0 : 2}
              className={cn(liked ? "text-accent fill-accent" : "text-text-3")}
            />
          </button>

          <button
            type="button"
            aria-label={s.playing ? t("player.pause") : t("player.play")}
            onClick={s.toggle}
            className="grid h-11 w-11 place-items-center rounded-full bg-text-1 text-black shadow-md transition-all active:scale-90"
          >
            {s.loading ? (
              <span className="h-4 w-4 rounded-full border-2 border-black/30 border-t-black spinner" />
            ) : s.playing ? (
              <Pause size={15} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={15} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
            )}
          </button>

          <button
            type="button"
            aria-label={t("player.next")}
            onClick={s.next}
            className="grid h-11 w-11 place-items-center rounded-full text-text-2 hover:text-text-1 transition-colors active:scale-90"
          >
            <SkipForward size={18} fill="currentColor" strokeWidth={0} />
          </button>
        </div>
      </div>
    </div>
  );
}
