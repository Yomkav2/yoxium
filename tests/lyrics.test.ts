import { expect, test } from "bun:test";
import { activeLyricIndex, createLyricsLoader, validLyrics } from "../src/lib/lyricsData";
import type { Lyrics, Track } from "../src/lib/types";
const track = (id: string) => ({ id, provider: "yandex" }) as Track;
const lyrics: Lyrics = { synced: true, provider: "yandex", lines: [{ time: 2, text: "Первая" }, { time: 5, text: "Вторая" }] };

test("storage/XML error content never becomes lyrics; synced lines sort once", () => {
  expect(validLyrics({ ...lyrics, synced: false, lines: [{ time: 0, text: "InternalErrorWe encountered an internal error X-Amz-Signature=redacted" }] })).toBeNull();
  expect(validLyrics({ ...lyrics, lines: [{ time: 0, text: "<Error>AccessDenied</Error>" }] })).toBeNull();
  expect(validLyrics({ ...lyrics, lines: [...lyrics.lines].reverse() })).toEqual(lyrics);
});
test("line lookup handles start, duplicate timestamps, end and plain lyrics", () => {
  expect(activeLyricIndex(lyrics, 0)).toBe(-1);
  expect(activeLyricIndex(lyrics, 1.75)).toBe(0);
  expect(activeLyricIndex(lyrics, 30)).toBe(1);
  expect(activeLyricIndex({ ...lyrics, lines: [{ time: 2, text: "a" }, { time: 2, text: "b" }] }, 2)).toBe(1);
  expect(activeLyricIndex({ ...lyrics, synced: false }, 30)).toBe(-1);
});
test("Zen/Game Sync share one request; failures retry and empty results expire", async () => {
  let count = 0, finish!: (value: Lyrics | null) => void, time = 0;
  const loader = createLyricsLoader(() => { count++; return new Promise((resolve) => { finish = resolve; }); }, () => time);
  const first = loader.get(track("a")), second = loader.get(track("a"));
  expect(count).toBe(1); finish(lyrics);
  expect(await first).toEqual(await second);
  expect(await loader.get(track("a"))).toEqual(lyrics); expect(count).toBe(1);
  const empty = loader.get(track("empty")); finish(null); await empty;
  expect(loader.read(track("empty"))).toBeNull(); time = 60_001;
  expect(loader.read(track("empty"))).toBeUndefined();
  let failures = 0;
  const retry = createLyricsLoader(async () => { if (++failures === 1) throw new Error("offline"); return lyrics; });
  expect(await retry.get(track("a"))).toBeNull(); expect(await retry.get(track("a"))).toEqual(lyrics);
});
test("cache is bounded and account invalidation prevents old responses from caching", async () => {
  const loader = createLyricsLoader(async () => lyrics, Date.now, 2);
  await loader.get(track("a")); await loader.get(track("b")); loader.read(track("a")); await loader.get(track("c"));
  expect(loader.read(track("b"))).toBeUndefined(); expect(loader.read(track("a"))).toEqual(lyrics);
  let finish!: (value: Lyrics | null) => void;
  const delayed = createLyricsLoader(() => new Promise((resolve) => { finish = resolve; }));
  const old = delayed.get(track("a")); delayed.clear(); finish(lyrics); await old;
  expect(delayed.read(track("a"))).toBeUndefined();
});
