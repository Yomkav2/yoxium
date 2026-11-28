import { expect, test } from "bun:test";
const stored = new Map<string, string>();
let fail = false;
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (fail) throw new Error("quota");
      stored.set(key, value);
    },
  },
});
const { saveLocalMetadata, withLocalMetadata } = await import(
  "../src/lib/localTrackMetadata"
);
const track = {
  id: "local_1",
  provider: "local",
  title: "Before",
  artist: "Artist",
  durationMs: 1000,
  cover: null,
  streamRef: { localPath: "/music/track.mp3" },
};
test("metadata propagates through saved collections without changing local identity or path", () => {
  saveLocalMetadata(track, {
    title: "After",
    artist: "New artist",
    cover: "data:image/png;base64,AA==",
  });
  const albums = [
    { id: "album", tracks: [track, { ...track, provider: "soundcloud" }] },
  ];
  const result = withLocalMetadata(albums);
  expect(result[0].tracks[0].title).toBe("After");
  expect(result[0].tracks[0].streamRef).toBe(track.streamRef);
  expect(result[0].tracks[0].id).toBe(track.id);
  expect(result[0].tracks[1].title).toBe("Before");
  expect(albums[0].tracks[0].title).toBe("Before");
});
test("failed persistence does not apply an edit only in memory", () => {
  fail = true;
  expect(() =>
    saveLocalMetadata(track, { title: "Lost", artist: "Artist", cover: null }),
  ).toThrow();
  fail = false;
  expect(withLocalMetadata([track])[0].title).toBe("After");
});

test('metadata survives library reload without duplicating the cover in the raw library document', async () => {
  stored.set('yoxium_local_tracks', JSON.stringify([track]));
  const { useLocalMusic } = await import('../src/lib/localMusic');
  expect(useLocalMusic.getState().tracks[0].title).toBe('After');
  useLocalMusic.getState().addTracks([{ ...track, id: 'local_2' }]);
  const raw = JSON.parse(stored.get('yoxium_local_tracks')!);
  expect(raw[0].title).toBe('Before');
  expect(raw[0].cover).toBeNull();
  useLocalMusic.getState().load();
  expect(useLocalMusic.getState().tracks[0].title).toBe('After');
});

test('duration backfill preserves custom title and cover after restart', async () => {
  saveLocalMetadata(track, { durationMs: 180123 });
  const updated = withLocalMetadata([track])[0];
  expect(updated.durationMs).toBe(180123);
  expect(updated.title).toBe('After');
  expect(updated.cover).toBe('data:image/png;base64,AA==');
  const { useLocalMusic } = await import('../src/lib/localMusic');
  useLocalMusic.getState().load();
  expect(useLocalMusic.getState().tracks[0].durationMs).toBe(180123);
});
