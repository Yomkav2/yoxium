import {
  Check,
  ChevronRight,
  Copy,
  Pencil,
  Download,
  FolderPlus,
  Heart,
  ImageDown,
  ListMusic,
  ListPlus,
  Maximize2,
  Pause,
  Pin,
  Play,
  Radio,
  Repeat1,
  Share2,
  ThumbsDown,
  Trash2,
  UserX,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useTranslation } from "react-i18next";
import { useToast } from "../lib/albums";
import { useAlbums } from "../lib/albums";
import { useCoverModal } from "../lib/coverModal";
import { useLikes } from "../lib/likes";
import { usePinned } from "../lib/pinned";
import { usePlayer } from "../lib/player";
import type { Track } from "../lib/types";
import { cn } from "../lib/format";
import { menuPosition } from "../lib/menuPosition";
import { communityError } from "../lib/community";
import { useLocalTrackEditor } from "./LocalTrackEditor";
import { inTauri, ipc } from "../lib/ipc";

interface MenuState {
  open: boolean;
  x: number;
  y: number;
  track: Track | null;
  /** When set, rows offer "remove from this album". */
  albumId: string | null;
  aboveY: number | null;
  show: (x: number, y: number, track: Track, albumId?: string | null, aboveY?: number | null) => void;
  hide: () => void;
}

export const useContextMenu = create<MenuState>((set) => ({
  open: false,
  x: 0,
  y: 0,
  track: null,
  albumId: null,
  aboveY: null,
  show: (x, y, track, albumId = null, aboveY = null) => set({ open: true, x, y, track, albumId, aboveY }),
  hide: () => set({ open: false }),
}));

/** Builds the standard menu for a track row. */
export function showTrackMenu(
  track: Track,
  x: number,
  y: number,
  albumId: string | null = null,
  aboveY: number | null = null,
): void {
  useContextMenu.getState().show(x, y, track, albumId, aboveY);
}

type Sub = "none" | "albums" | "cover" | "new-album";

export function ContextMenu() {
  const { t } = useTranslation();
  const { open, x, y, track, albumId, aboveY, hide } = useContextMenu();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [sub, setSub] = useState<Sub>("none");
  const [newName, setNewName] = useState("");
  const likes = useLikes();
  const pinnedStore = usePinned();
  const albums = useAlbums((s) => s.albums);
  const toast = useToast((s) => s.show);
  const loop = usePlayer((s) => s.loop);

  useEffect(() => {
    if (!open) {
      setSub("none");
      setNewName("");
      return;
    }
    const close = () => hide();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, hide]);

  useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const place = () => {
      const rect = menuRef.current?.getBoundingClientRect();
      if (rect) setPos(menuPosition(x, y, rect.width, rect.height, window.innerWidth, window.innerHeight, aboveY));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(menuRef.current);
    window.addEventListener("resize", place);
    return () => { observer.disconnect(); window.removeEventListener("resize", place); };
  }, [open, x, y, aboveY, sub, track]);

  if (!open || !track) return null;

  const liked = likes.isLiked(track);

  const iconBtn = (
    active: boolean,
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
  ) => (
    <button
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid h-9 w-9 place-items-center rounded-lg bg-surface-2 raised transition-colors cursor-pointer",
        active
          ? "text-accent hover:bg-surface-3"
          : "text-text-1 hover:bg-surface-3",
      )}
    >
      {icon}
    </button>
  );

  const item = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    danger = false,
    trailing?: React.ReactNode,
  ) => (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer",
        danger ? "text-accent-strong hover:bg-accent/15" : "text-text-1 hover:bg-white/5",
      )}
    >
      <span className={danger ? "text-accent-strong" : "text-text-2"}>{icon}</span>
      <span className="truncate flex-1">{label}</span>
      {trailing}
    </button>
  );

  const share = () => {
    const url = track.permalink ?? null;
    if (url) {
      void navigator.clipboard?.writeText(url).catch(() => {});
      toast(t("menu.linkCopied"));
    }
    hide();
  };

  const save = () => {
    void ipc<string>("save_track", { track })
      .then((path) => toast(t("menu.savedTo", { path })))
      .catch(() => toast(t("menu.saveFailed")));
    hide();
  };

  const copyCover = async () => {
    if (!track.cover) return;
    try {
      const resp = await fetch(track.cover);
      const blob = await resp.blob();
      const img = new Image();
      const url = URL.createObjectURL(blob);
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 400;
      canvas.height = img.naturalHeight || 400;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            void navigator.clipboard?.write([
              new ClipboardItem({ "image/png": pngBlob }),
            ]);
            toast(t("menu.coverCopied", "Cover image copied"));
          }
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    } catch {
      void navigator.clipboard?.writeText(track.cover);
      toast(t("menu.coverCopied", "Cover link copied"));
    }
    hide();
  };

  const saveCover = async () => {
    if (!track.cover) return;
    try {
      const resp = await fetch(track.cover);
      const blob = await resp.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const safeTitle = (track.title || "cover").replace(/[\\/:*?"<>|]/g, "_");
      a.download = `${safeTitle}_cover.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
      toast(t("menu.coverSaved", "Cover image saved"));
    } catch {
      toast(t("menu.saveFailed"));
    }
    hide();
  };

  return (
    <div
      ref={menuRef}
      data-track-context-menu
      role="menu"
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: pos.x, top: pos.y }}
      className={cn(
        "fixed z-[80] w-60 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto rounded-2xl p-1.5 fade-in",
        "floating-surface",
        "border border-white/10 border-t-white/35",
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_24px_50px_-12px_rgba(0,0,0,0.95)]",
      )}
    >
      {/* Icon row */}
      <div className="flex items-center justify-between gap-1 px-0.5 pb-1">
        {iconBtn(
          false,
          t("menu.play"),
          usePlayer.getState().playing && usePlayer.getState().queue[
            usePlayer.getState().order[usePlayer.getState().orderPos]
          ]?.id === track.id ? (
            <Pause size={15} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={15} fill="currentColor" strokeWidth={0} />
          ),
          () => {
            usePlayer.getState().playTrack(track);
            hide();
          },
        )}
        {iconBtn(
          liked,
          liked ? t("menu.unlike") : t("menu.like"),
          <Heart size={15} fill={liked ? "currentColor" : "none"} />,
          () => {
            void likes.toggle(track);
            hide();
          },
        )}
        {iconBtn(
          loop === "one",
          t("menu.repeat"),
          <Repeat1 size={15} />,
          () => {
            usePlayer.setState({ loop: "one" });
            toast(t("menu.repeatOn"));
            hide();
          },
        )}
        {iconBtn(
          pinnedStore.isPinned(track),
          pinnedStore.isPinned(track) ? t("menu.unpin") : t("menu.pin"),
          <Pin size={15} fill={pinnedStore.isPinned(track) ? "currentColor" : "none"} />,
          () => {
            void pinnedStore
              .toggle(track)
              .then(() => toast(pinnedStore.isPinned(track) ? t("menu.pinned") : t("menu.unpinned")))
              .catch(() => toast(t("common.error")));
            hide();
          },
        )}
      </div>

      <div className="mx-1 my-1 border-t border-white/10" />

      {sub === "none" && (
        <div className="flex flex-col">
          {/* Group 1: Playback & Queue */}
          <div className="flex flex-col">
            {item(t("menu.playNext", "Play next"), <ListPlus size={15} />, () => {
              usePlayer.getState().playNext(track);
              toast(t("menu.addedPlayNext", "Playing next"));
              hide();
            })}
            {item(t("menu.addToQueue", "Add to queue"), <ListMusic size={15} />, () => {
              usePlayer.getState().addToQueue(track);
              toast(t("menu.addedToQueue", "Added to queue"));
              hide();
            })}
            {track.provider === "yandex" &&
              item(t("menu.startWaveOnTrack", "Start radio on track"), <Radio size={15} />, () => {
                void usePlayer.getState().startWave([`track:${track.id}`]);
                toast(t("menu.waveStarted", "Started radio on track"));
                hide();
              })}
          </div>

          <div className="mx-1 my-1 border-t border-white/5" />

          {/* Group 2: Library & Playlists */}
          <div className="flex flex-col">
            {item(
              t("menu.addToAlbum"),
              <FolderPlus size={15} />,
              () => setSub("albums"),
              false,
              <ChevronRight size={14} className="text-text-3" />,
            )}
            {albumId &&
              item(
                t("menu.removeFromAlbum"),
                <Trash2 size={15} />,
                () => {
                  void useAlbums.getState().removeTrack(albumId, track).then(()=>toast(t("albums.trackRemoved"))).catch(error=>toast(t(communityError(error))));
                  hide();
                },
                true,
              )}
          </div>

          <div className="mx-1 my-1 border-t border-white/5" />

          {item(t("menu.copyTitle"), <Copy size={15} />, () => {
            const copied = inTauri ? ipc("copy_track_title", { track }) : navigator.clipboard?.writeText(track.title) ?? Promise.reject(new Error("clipboard_unavailable"));
            void copied.then(() => toast(t("menu.titleCopied"))).catch(() => toast(t("common.error")));
            hide();
          })}
          {track.provider === "local" && item(t("local.editTrack"), <Pencil size={15}/>, () => { useLocalTrackEditor.getState().show(track); hide(); })}
          {/* Group 3: Media & Sharing */}
          <div className="flex flex-col">
            {track.cover &&
              item(
                t("menu.coverSubmenu", "Cover"),
                <ImageDown size={15} />,
                () => setSub("cover"),
                false,
                <ChevronRight size={14} className="text-text-3" />,
              )}
            {item(t("menu.save"), <Download size={15} />, save)}
            {track.permalink &&
              item(t("menu.share"), <Share2 size={15} />, share)}
          </div>

          {/* Group 4: Recommendations (if Yandex) */}
          {track.provider === "yandex" && (
            <>
              <div className="mx-1 my-1 border-t border-white/5" />
              <div className="flex flex-col">
                {item(t("menu.dislikeTrack"), <ThumbsDown size={15} />, () => {
                  void usePlayer.getState().dislikeCurrent("track");
                  hide();
                })}
                {track.artistId &&
                  item(t("menu.dislikeArtist"), <UserX size={15} />, () => {
                    void usePlayer.getState().dislikeCurrent("artist");
                    hide();
                  })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Submenu: Cover options */}
      {sub === "cover" && (
        <div className="flex flex-col">
          <button
            onClick={() => setSub("none")}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-3 hover:text-text-1 cursor-pointer transition-colors"
          >
            <ChevronRight size={13} className="rotate-180" />
            <span>{t("menu.coverSubmenu", "Cover")}</span>
          </button>
          <div className="mx-1 my-1 border-t border-white/5" />
          {item(t("menu.viewCover", "View cover"), <Maximize2 size={15} />, () => {
            useCoverModal.getState().show(track);
            hide();
          })}
          {item(t("menu.copyCover", "Copy cover image"), <Copy size={15} />, copyCover)}
          {item(t("menu.saveCover", "Save cover image"), <ImageDown size={15} />, saveCover)}
        </div>
      )}

      {/* Submenu: Add to Album */}
      {sub === "albums" && (
        <div className="flex flex-col">
          <button
            onClick={() => setSub("none")}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-3 hover:text-text-1 cursor-pointer transition-colors"
          >
            <ChevronRight size={13} className="rotate-180" />
            <span>{t("menu.addToAlbum")}</span>
          </button>
          <div className="mx-1 my-1 border-t border-white/5" />
          {albums.map((album) => {
            const inAlbum = useAlbums.getState().isTrackIn(album, track);
            return (
              <button
                key={album.id}
                onClick={() => {
                  if (inAlbum) toast(t("menu.alreadyInAlbum"));
                  else void useAlbums.getState().addTrack(album.id, track).then(() => toast(t("menu.addedTo", { name: album.name }))).catch(error => toast(t(communityError(error))));
                  hide();
                }}
                disabled={album.subscription?.enabled} className="disabled:cursor-default disabled:opacity-40 flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-[13px] font-medium text-text-1 transition-colors hover:bg-surface-2 cursor-pointer"
              >
                <span className="w-4 text-text-2">
                  {inAlbum && <Check size={13} className="text-accent" />}
                </span>
                <span className="min-w-0 flex-1 truncate">{album.name}</span>
                <span className="text-[11px] tabular-nums text-text-3">{album.tracks.length}</span>
              </button>
            );
          })}
          {item(t("menu.newAlbum"), <FolderPlus size={15} />, () => setSub("new-album"))}
        </div>
      )}

      {/* Submenu: Create New Album */}
      {sub === "new-album" && (
        <div className="flex flex-col gap-2 p-1.5">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSub("albums")}
              className="grid h-7 w-7 place-items-center rounded-md text-text-2 hover:bg-surface-2 cursor-pointer"
            >
              <ChevronRight size={14} className="rotate-180" />
            </button>
            <span className="text-[12px] font-semibold text-text-1">{t("menu.newAlbum")}</span>
          </div>
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newName.trim()) {
                void useAlbums
                  .getState()
                  .create(newName.trim(), track.cover)
                  .then((album) => {
                    if (!album) { toast(t("common.error")); return; }
                    return useAlbums.getState().addTrack(album.id, track).then(() => toast(t("menu.addedTo", { name: album.name })));
                  }).catch(error => toast(t(communityError(error))));
                hide();
              }
            }}
            placeholder={t("menu.albumName")}
            className="h-9 rounded-lg bg-surface-2 px-3 text-sm text-text-1 outline-none raised placeholder:text-text-3 focus:ring-1 focus:ring-white/15"
          />
          <button
            disabled={!newName.trim()}
            onClick={() => {
              void useAlbums
                .getState()
                .create(newName.trim(), track.cover)
                .then((album) => {
                  if (!album) { toast(t("common.error")); return; }
                  return useAlbums.getState().addTrack(album.id, track).then(() => toast(t("menu.addedTo", { name: album.name })));
                }).catch(error => toast(t(communityError(error))));
              hide();
            }}
            className="h-9 rounded-lg bg-accent text-sm font-semibold text-white raised transition-colors hover:bg-accent-strong disabled:cursor-default disabled:bg-surface-3 disabled:text-text-3 cursor-pointer"
          >
            {t("common.save")}
          </button>
        </div>
      )}
    </div>
  );
}
