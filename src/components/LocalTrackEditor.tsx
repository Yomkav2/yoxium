import { useEffect, useState } from "react";
import { create } from "zustand";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { AlbumCoverPicker } from "./AlbumCoverPicker";
import { useLocalMusic } from "../lib/localMusic";
import {
  localMetadata,
  saveLocalMetadata,
  withLocalMetadata,
} from "../lib/localTrackMetadata";
import { usePlayer } from "../lib/player";
import { useLikes } from "../lib/likes";
import { usePinned } from "../lib/pinned";
import { useAlbums, useToast } from "../lib/albums";
import type { Track } from "../lib/types";
export const useLocalTrackEditor = create<{
  track: Track | null;
  show: (track: Track | null) => void;
}>((set) => ({ track: null, show: (track) => set({ track }) }));
export function LocalTrackEditor() {
  const { t } = useTranslation();
  const { track, show } = useLocalTrackEditor();
  const [title, setTitle] = useState(""),
    [artist, setArtist] = useState(""),
    [cover, setCover] = useState<string | null>(null);
  useEffect(() => {
    if (track) {
      const current = localMetadata(track);
      setTitle(current.title);
      setArtist(current.artist);
      setCover(current.cover ?? null);
    }
  }, [track]);
  useEffect(() => {
    if (!track) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        show(null);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [track, show]);
  if (!track) return null;
  const save = () => {
    if (!title.trim()) return;
    try {
      saveLocalMetadata(track, {
        title: title.trim(),
        artist: artist.trim(),
        cover,
      });
      const tracks = useLocalMusic.getState().tracks.map(localMetadata);
      useLocalMusic.setState({ tracks });
      usePlayer.setState((s) => ({ queue: s.queue.map(localMetadata) }));
      useLikes.setState((s) => ({ local: s.local.map(localMetadata) }));
      usePinned.setState((s) => ({ tracks: s.tracks.map(localMetadata) }));
      useAlbums.setState((s) => ({ albums: withLocalMetadata(s.albums) }));
      show(null);
    } catch {
      useToast.getState().show(t("common.error"));
    }
  };
  return (
    <div
      role="presentation"
      className="fixed inset-0 z-[100] grid place-items-center dialog-backdrop p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) show(null);
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="local-edit-title"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="dialog-surface w-full max-w-md rounded-2xl border border-white/10 p-5 shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 id="local-edit-title" className="text-lg font-semibold">
            {t("local.editTrack")}
          </h2>
          <button
            type="button"
            onClick={() => show(null)}
            aria-label={t("common.close")}
            className="p-2 text-text-3 hover:text-text-1"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex justify-center mb-4">
          <AlbumCoverPicker value={cover} onChange={setCover} />
        </div>
        <label className="block text-xs text-text-2 mb-3">
          {t("local.trackTitle")}
          <input
            autoFocus
            required
            maxLength={300}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-surface-2 px-3 py-2 text-sm text-text-1 outline-none focus:border-white/30"
          />
        </label>
        <label className="block text-xs text-text-2 mb-5">
          {t("local.trackArtist")}
          <input
            maxLength={300}
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-surface-2 px-3 py-2 text-sm text-text-1 outline-none focus:border-white/30"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => show(null)}
            className="rounded-lg bg-surface-2 px-4 py-2 text-sm"
          >
            {t("common.cancel")}
          </button>
          <button
            disabled={!title.trim()}
            className="rounded-lg bg-text-1 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
