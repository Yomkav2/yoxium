import { expect, mock, test } from 'bun:test';
let token: string | null = 'account-one';
let loaded = false;
let failure = '';
let configLoads = 0;
const tracks = [{ id: 'song', provider: 'spotify', title: 'Song', artist: 'Artist', durationMs: 120000, streamRef: {} }];
const config = { get loaded() { return loaded; }, get config() { return { spotifyToken: token }; }, load: async () => { loaded = true; configLoads++; } };
mock.module('../src/lib/config', () => ({ useConfig: { getState: () => config } }));
mock.module('../src/lib/ipc', () => ({ ipc: async (command: string) => {
  if (command === 'spotify_liked_tracks') { if (failure) throw new Error(failure); return tracks; }
  return [];
} }));
mock.module('../src/lib/library', () => ({ useLibrary: { getState: () => ({ feed: null }) }, useSoundCloud: { getState: () => ({ user: null }) } }));
mock.module('../src/lib/albums', () => ({ useToast: { getState: () => ({ show: () => {} }) } }));
mock.module('../src/i18n', () => ({ default: { t: (key: string) => key } }));
const { useLikes } = await import('../src/lib/likes');

test('Spotify likes wait for config at startup and distinguish failure from an empty library', async () => {
  await useLikes.getState().load();
  expect(configLoads).toBe(1);
  expect(useLikes.getState().spTracks).toEqual(tracks);
  expect(useLikes.getState().spError).toBeNull();
  failure = 'network';
  await useLikes.getState().load();
  expect(useLikes.getState().spTracks).toEqual(tracks);
  expect(useLikes.getState().spError).toBe('errors.spotifyLikesFailed');
});

test('another account never inherits the previous accounts cached likes', async () => {
  token = 'account-two'; failure = 'spotify_reconnect_required';
  await useLikes.getState().load();
  expect(useLikes.getState().spTracks).toEqual([]);
  expect(useLikes.getState().spError).toBe('errors.spotifyReconnect');
});

test('disconnect removes the remote library and its error', async () => {
  token = null; failure = 'Spotify not logged in';
  await useLikes.getState().load();
  expect(useLikes.getState().spAuthed).toBe(false);
  expect(useLikes.getState().spTracks).toEqual([]);
  expect(useLikes.getState().spError).toBeNull();
});


test('a successful backend login loads likes even before the frontend token snapshot refreshes', async () => {
  token = null; failure = '';
  await useLikes.getState().load();
  expect(useLikes.getState().spTracks).toEqual(tracks);
  expect(useLikes.getState().spAuthed).toBe(true);
});
