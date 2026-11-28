import { History, ListMusic, Play, ThumbsDown, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArtistLinks } from "./ArtistLinks";
import { Cover } from "./Cover";
import { ProviderBadge } from "./ProviderBadge";
import { cn, fmtTime } from "../lib/format";
import { useConfig } from "../lib/config";
import { getAnimationParams } from "../lib/animation";
import { usePlayer } from "../lib/player";
import { moveItem, useTrackReorder } from "../lib/useTrackReorder";
import { useQueueDrawer } from "../lib/queueDrawer";
import type { Track } from "../lib/types";

export function QueueDrawer() {
  const { t } = useTranslation();
  const { open, setOpen, revealCurrent } = useQueueDrawer();
  const sidebarPosition = useConfig((s) => s.config.sidebarPosition ?? "left");
  const isLeft = sidebarPosition === "right";
  const queue = usePlayer((s) => s.queue);
  const order = usePlayer((s) => s.order);
  const orderPos = usePlayer((s) => s.orderPos);
  const wave = usePlayer((s) => s.wave);
  const waveHistory = usePlayer((s) => s.waveHistory);
  const dislikeCurrent = usePlayer((s) => s.dislikeCurrent);
  const clearQueue = usePlayer((s) => s.clearQueue);
  const removeFromQueue = usePlayer((s) => s.removeFromQueue);

  const animationPreset = useConfig((s) => s.config.animationPreset);
  const customAnimationDuration = useConfig((s) => s.config.customAnimationDuration);
  const customAnimationEasing = useConfig((s) => s.config.customAnimationEasing);
  const { durationMs } = getAnimationParams({
    animationPreset,
    customAnimationDuration,
    customAnimationEasing,
  });

  const currentRef = useRef<HTMLDivElement>(null);
  const handledReveal = useRef(0);
  const [tab, setTab] = useState<"upcoming" | "history">("upcoming");
  const [shouldRender, setShouldRender] = useState(open);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setShouldRender(true);
      setIsClosing(false);
    } else if (shouldRender && !isClosing) {
      if (durationMs <= 0) {
        setShouldRender(false);
        setIsClosing(false);
      } else {
        setIsClosing(true);
        const timer = setTimeout(() => {
          setShouldRender(false);
          setIsClosing(false);
        }, durationMs);
        return () => clearTimeout(timer);
      }
    }
  }, [open, shouldRender, isClosing, durationMs]);

  useEffect(() => {
    if (revealCurrent) setTab("upcoming");
  }, [revealCurrent]);
  useEffect(() => {
    if (open && shouldRender && tab === "upcoming" && revealCurrent !== handledReveal.current && currentRef.current) {
      currentRef.current?.scrollIntoView({ block: "nearest" });
      currentRef.current.focus({ preventScroll: true });
      handledReveal.current = revealCurrent;
    }
  }, [open, shouldRender, tab, revealCurrent]);

  const handleClose = () => {
    setOpen(false);
  };

  const upcomingTracks = useMemo(() => {
    const list: { track: Track; orderPosIndex: number; isCurrent: boolean }[] = [];
    if (order.length > 0 && orderPos >= 0) {
      for (let i = orderPos; i < order.length; i++) {
        const tr = queue[order[i]];
        if (tr) {
          list.push({
            track: tr,
            orderPosIndex: i,
            isCurrent: i === orderPos,
          });
        }
      }
    }
    return list;
  }, [queue, order, orderPos]);

  const historyTracks = useMemo(() => waveHistory.slice().reverse(), [waveHistory]);

  const { rootProps, rowProps } = useTrackReorder((from, to) => {
    const state = usePlayer.getState();
    state.reorderQueue(moveItem(state.order, from, to));
  });
  if (!shouldRender) return null;

  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-0 top-[calc(48px+env(safe-area-inset-top,0px))] z-40 flex items-center transition-colors",
        isLeft ? "justify-start" : "justify-end",
        "dialog-backdrop drawer-backdrop",
        isClosing ? "backdrop-out" : "backdrop-in",
      )}
      onClick={handleClose}
    >
      <div
        className={cn(
          "relative flex h-full w-full max-w-sm sm:max-w-md flex-col dialog-surface p-5 pb-24 shadow-2xl",
          isLeft ? "border-r border-white/10" : "border-l border-white/10",
          isLeft
            ? isClosing
              ? "drawer-out-left"
              : "drawer-in-left"
            : isClosing
              ? "drawer-out"
              : "drawer-in",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 border border-white/10 text-white">
              <ListMusic size={20} strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <h2 className="font-syncopate uppercase tracking-wider text-sm font-bold text-text-1 truncate">
                {wave ? t("wave.queueTitle", "My Wave Queue") : t("player.queue", "Playback Queue")}
              </h2>
              <p className="text-xs text-text-3 truncate">
                {tab === "upcoming"
                  ? `${upcomingTracks.length} ${t("home.tracks", "tracks")}`
                  : `${historyTracks.length} ${t("home.tracks", "played")}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!wave && upcomingTracks.length > 1 && (
              <button
                type="button"
                onClick={clearQueue}
                title={t("player.clearQueue", "Clear queue")}
                className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-surface-2 text-text-3 hover:text-rose-400 hover:bg-surface-3 transition-colors text-xs border border-white/10"
              >
                <Trash2 size={13} />
                <span className="hidden sm:inline">{t("player.clear", "Clear")}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white transition-colors border border-white/10"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>
        </div>

        {/* Tab switch: Upcoming vs History */}
        <div className="flex items-center gap-1.5 pt-3 pb-2">
          <button
            type="button"
            onClick={() => setTab("upcoming")}
            className={`flex items-center gap-1.5 h-8 rounded-lg px-3.5 text-xs font-semibold raised transition-colors ${
              tab === "upcoming"
                ? "bg-text-1 text-black font-bold"
                : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1"
            }`}
          >
            <ListMusic size={14} />
            <span>{t("player.upcoming", "Upcoming")} ({upcomingTracks.length})</span>
          </button>
          {waveHistory.length > 0 && (
            <button
              type="button"
              onClick={() => setTab("history")}
              className={`flex items-center gap-1.5 h-8 rounded-lg px-3.5 text-xs font-semibold raised transition-colors ${
                tab === "history"
                  ? "bg-text-1 text-black font-bold"
                  : "bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text-1"
              }`}
            >
              <History size={14} />
              <span>{t("player.history", "History")} ({historyTracks.length})</span>
            </button>
          )}
        </div>

        {/* Tracks List */}
        <div {...rootProps} className="flex-1 overflow-y-auto py-2 space-y-1.5 pr-1">
          {tab === "upcoming" ? (
            upcomingTracks.length > 0 ? (
              upcomingTracks.map(({ track, orderPosIndex, isCurrent }) => (
                <div
                  {...rowProps(orderPosIndex)}
                  ref={isCurrent ? currentRef : undefined}
                  tabIndex={isCurrent ? -1 : undefined}
                  key={`upcoming-${track.id}-${orderPosIndex}`}
                  className={cn(
                    "group flex items-center gap-3 rounded-xl p-2.5 transition-colors border",
                    isCurrent
                      ? "bg-surface-2 border-white/10 text-white"
                      : "border-transparent hover:bg-surface-2/70 text-text-2 hover:text-text-1",
                  )}
                >
                  <div className="relative shrink-0" style={{ touchAction: "none" }}>
                    <Cover src={track.cover} size={42} rounded="rounded-lg" />
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => {
                          usePlayer.getState().playQueueIndex(orderPosIndex);
                        }}
                        title="Play this track"
                        className="absolute inset-0 grid place-items-center rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Play size={14} fill="currentColor" strokeWidth={0} />
                      </button>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p
                        className={`truncate text-xs font-semibold ${
                          isCurrent ? "text-accent" : "text-text-1"
                        }`}
                      >
                        {track.title}
                      </p>
                      {isCurrent && (
                        <span className="shrink-0 flex items-center gap-1 rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-accent border border-accent/30">
                          <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
                          Playing
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-text-3 min-w-0">
                      <ArtistLinks track={track} onNavigate={handleClose} className="truncate" />
                      <ProviderBadge provider={track.provider} className="h-3 w-3 shrink-0" />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] tabular-nums text-text-3 mr-1">
                      {fmtTime(track.durationMs / 1000)}
                    </span>
                    {isCurrent && wave && (
                      <button
                        type="button"
                        title={t("menu.dislikeTrack", "Don't recommend")}
                        onClick={() => void dislikeCurrent("track")}
                        className="grid h-7 w-7 place-items-center rounded-lg text-text-3 hover:bg-surface-3 hover:text-text-1 transition-colors"
                      >
                        <ThumbsDown size={13} />
                      </button>
                    )}
                    {!isCurrent && !wave && (
                      <button
                        type="button"
                        title={t("player.removeFromQueue", "Remove from queue")}
                        onClick={() => removeFromQueue(orderPosIndex)}
                        className="opacity-0 group-hover:opacity-100 grid h-7 w-7 place-items-center rounded-lg text-text-3 hover:text-rose-400 hover:bg-surface-3 transition-all"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-center text-text-3">
                <ListMusic size={32} className="mb-2 opacity-40" />
                <p className="text-sm">{t("player.emptyQueue", "Queue is empty")}</p>
              </div>
            )
          ) : historyTracks.length > 0 ? (
            historyTracks.map((track, hIdx) => (
              <div
                key={`history-${track.id}-${hIdx}`}
                className="group flex items-center gap-3 rounded-xl p-2.5 transition-colors border border-transparent hover:bg-surface-2/70 text-text-2 hover:text-text-1"
              >
                <div className="relative shrink-0" style={{ touchAction: "none" }}>
                  <Cover src={track.cover} size={42} rounded="rounded-lg" />
                  <button
                    type="button"
                    onClick={() => {
                      const p = usePlayer.getState();
                      if (p.wave) {
                        const existingIdx = p.order.findIndex(
                          (idx) => p.queue[idx]?.id === track.id,
                        );
                        if (existingIdx !== -1) {
                          p.playQueueIndex(existingIdx);
                          return;
                        }
                        const newQueue = [...p.queue, track];
                        const newTrackIdx = newQueue.length - 1;
                        const currentPos = Math.max(0, p.orderPos);
                        const newOrder = [
                          ...p.order.slice(0, currentPos + 1),
                          newTrackIdx,
                          ...p.order.slice(currentPos + 1),
                        ];
                        usePlayer.setState({ queue: newQueue, order: newOrder });
                        p.playQueueIndex(currentPos + 1);
                      } else {
                        p.playTrack(track);
                      }
                    }}
                    title="Play this track"
                    className="absolute inset-0 grid place-items-center rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Play size={14} fill="currentColor" strokeWidth={0} />
                  </button>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-text-1">{track.title}</p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-text-3 min-w-0">
                    <ArtistLinks track={track} onNavigate={handleClose} className="truncate" />
                    <ProviderBadge provider={track.provider} className="h-3 w-3 shrink-0" />
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] tabular-nums text-text-3">
                    {fmtTime(track.durationMs / 1000)}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center text-text-3">
              <History size={32} className="mb-2 opacity-40" />
              <p className="text-sm">{t("player.emptyHistory", "No played tracks yet")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
