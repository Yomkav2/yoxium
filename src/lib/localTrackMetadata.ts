import { useSyncExternalStore } from "react";
import type { Track } from "./types";
type Patch = Partial<Pick<Track, "title" | "artist" | "cover" | "durationMs">>;
const key = "yoxium_local_metadata";
let patches: Record<string, Patch> = {};
try {
  const saved = JSON.parse(localStorage.getItem(key) || "{}");
  if (saved && typeof saved === "object" && !Array.isArray(saved)) {
    for (const [id, patch] of Object.entries(saved)) {
      const p = patch as Patch | null;
      if (p && typeof p === "object" &&
        (p.title === undefined || typeof p.title === "string") &&
        (p.artist === undefined || typeof p.artist === "string") &&
        (p.cover === undefined || p.cover === null || typeof p.cover === "string") &&
        (p.durationMs === undefined || (Number.isFinite(p.durationMs) && p.durationMs > 0)))
        patches[id] = p;
    }
  }
} catch {
  /* Fresh library. */
}
let hasPatches = Object.keys(patches).length > 0;
let revision = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const ignore = () => () => {};
const snapshot = () => revision;
const emptySnapshot = () => 0;
/** Existing album/queue copies update when an old file's duration is discovered. */
export function useLocalTrack(track: Track): Track {
  const local = track.provider === "local";
  useSyncExternalStore(local ? subscribe : ignore, local ? snapshot : emptySnapshot, emptySnapshot);
  return localMetadata(track);
}
export function localMetadata(track: Track): Track {
  const patch =
    track.provider === "local" && Object.hasOwn(patches, track.id)
      ? patches[track.id]
      : undefined;
  return patch
    ? { ...track, ...patch, ...(patch.artist !== undefined ? { artists: [{ name: patch.artist }] } : {}) }
    : track;
}
export function saveLocalMetadata(track: Track, patch: Patch) {
  const next = { ...patches, [track.id]: { ...patches[track.id], ...patch } };
  localStorage.setItem(key, JSON.stringify(next));
  patches = next;
  hasPatches = true;
  revision++;
  listeners.forEach(listener => listener());
}
/** Backend collections can contain saved copies of a local track. Keep identity/path intact. */
export function withLocalMetadata<T>(value: T): T {
  if (!hasPatches) return value;
  if (Array.isArray(value)) return value.map(withLocalMetadata) as T;
  if (!value || typeof value !== "object") return value;
  const row = value as Record<string, unknown>;
  if (
    row.provider === "local" &&
    typeof row.id === "string" &&
    typeof row.title === "string"
  )
    return localMetadata(value as unknown as Track) as T;
  if (Array.isArray(row.tracks))
    return { ...row, tracks: withLocalMetadata(row.tracks) } as T;
  return value;
}
