import type { Lyrics, Track } from "./types";

export function validLyrics(value: Lyrics | null): Lyrics | null {
  if (!value?.lines?.length) return null;
  const text = value.lines.map((line) => line.text).join("\n").trim();
  if (!text || /^\s*(?:<\?xml|<error|<!doctype|<html|\{\s*"error)/i.test(text) || /x-amz-|internalerror/i.test(text) || text.includes("Подключите подписку")) return null;
  const lines = value.lines.filter((line) => typeof line.text === "string" && Number.isFinite(line.time) && line.time >= 0);
  if (!lines.length) return null;
  return { ...value, lines: value.synced ? [...lines].sort((a, b) => a.time - b.time) : lines };
}

export function activeLyricIndex(lyrics: Lyrics | null, position: number) {
  if (!lyrics?.synced) return -1;
  let low = 0, high = lyrics.lines.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (lyrics.lines[mid].time <= position + .25) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

/** Share requests from Zen and Game Sync and bound memory retained during long sessions. */
export function createLyricsLoader(fetch: (track: Track) => Promise<Lyrics | null>, now = Date.now, capacity = 128) {
  const cache = new Map<string, { value: Lyrics | null; expires: number }>();
  const pending = new Map<string, Promise<Lyrics | null>>();
  let generation = 0;
  const keyOf = (track: Track) => `${track.provider}:${track.id}`;
  const read = (track: Track) => {
    const key = keyOf(track), entry = cache.get(key);
    if (!entry) return undefined;
    if (entry.expires <= now()) { cache.delete(key); return undefined; }
    cache.delete(key); cache.set(key, entry);
    return entry.value;
  };
  return {
    read,
    clear() { generation++; cache.clear(); pending.clear(); },
    get(track: Track): Promise<Lyrics | null> {
      const cached = read(track);
      if (cached !== undefined) return Promise.resolve(cached);
      const key = keyOf(track), existing = pending.get(key);
      if (existing) return existing;
      const started = generation;
      const request = fetch(track).then((result) => {
        const value = validLyrics(result);
        if (started === generation) {
          cache.set(key, { value, expires: now() + (value ? 30 * 60_000 : 60_000) });
          while (cache.size > capacity) cache.delete(cache.keys().next().value!);
        }
        return value;
      }).catch(() => null).finally(() => {
        if (pending.get(key) === request) pending.delete(key);
      });
      pending.set(key, request);
      return request;
    },
  };
}
