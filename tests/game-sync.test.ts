import { describe, expect, mock, test } from "bun:test";
import { DEFAULT_ROBLOX_CONFIG, ROBLOX_SCRIPT, effectiveRobloxConfig, robloxAppearance } from "../src/lib/roblox";
import { moveItem } from "../src/lib/useTrackReorder";

const resolve = mock(async () => "http://stream");
const playAudio = mock(async () => {});
mock.module("../src/lib/ipc", () => ({ inTauri: false, ipc: resolve }));
class FakeAudio {
  static instance: FakeAudio;
  private listeners = new Map<string, (() => void)[]>();
  constructor() { FakeAudio.instance = this; }
  preload = ""; crossOrigin = ""; src = ""; volume = 1; muted = false;
  readyState = 4; networkState = 1;
  paused = true; currentTime = 0; duration = 60;
  addEventListener(name: string, fn: () => void) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn]); }
  emit(name: string) { this.listeners.get(name)?.forEach((fn) => fn()); }
  removeAttribute() { this.src = ""; } load() {} pause() { this.paused = true; }
  async play() { await playAudio(); this.paused = false; }
}
Object.assign(globalThis, { Audio: FakeAudio, HTMLMediaElement: { NETWORK_NO_SOURCE: 3, HAVE_NOTHING: 0 }, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {} });
const { getCachedOrResolveStream, usePlayer, currentTrack } = await import("../src/lib/player");
const { useLikes } = await import("../src/lib/likes");
const { applyRobloxLike, applyGameDislike } = await import("../src/lib/api_sync");
const track = (provider: string, id: string) => ({ provider, id, title: id, artist: "Artist", durationMs: 60000, streamRef: null, artists: [] }) as any;

describe("playback regressions", () => {
  test("late audio events cannot report a false pause or false play", () => {
    const audio = FakeAudio.instance;
    audio.paused = false;
    usePlayer.setState({ playing: true, loading: false });
    audio.emit("pause");
    expect(usePlayer.getState().playing).toBe(true);
    audio.paused = true;
    usePlayer.setState({ playing: false });
    audio.emit("play");
    expect(usePlayer.getState().playing).toBe(false);
    usePlayer.setState({ playing: true });
    audio.emit("pause");
    expect(usePlayer.getState().playing).toBe(false);
  });
  test("resuming during the pause fade restores playing state", async () => {
    const audio = FakeAudio.instance;
    audio.src = "http://stream";
    audio.paused = false;
    usePlayer.setState({ queue: [track("yandex", "rapid-toggle")], order: [0], orderPos: 0, playing: true, loading: false });
    usePlayer.getState().toggle();
    expect(usePlayer.getState().playing).toBe(false);
    expect(audio.paused).toBe(false);
    audio.emit("play");
    expect(usePlayer.getState().playing).toBe(false);
    usePlayer.getState().toggle();
    await Bun.sleep(0);
    expect(usePlayer.getState().playing).toBe(true);
    audio.emit("pause");
    expect(usePlayer.getState().playing).toBe(true);
    usePlayer.setState({ playing: false, queue: [], order: [], orderPos: -1 });
  });
  test("a failed resolver is evicted so the next attempt can work", async () => {
    resolve.mockRejectedValueOnce(new Error("temporary outage"));
    const song = track("yandex", "retry-track");
    await expect(getCachedOrResolveStream(song)).rejects.toThrow("temporary outage");
    expect(await getCachedOrResolveStream(song)).toBe("http://stream");
  });
  test("equal IDs from different providers have separate stream entries", async () => {
    const before = resolve.mock.calls.filter(([command]) => command === "resolve_stream").length;
    await getCachedOrResolveStream(track("yandex", "same-id"));
    await getCachedOrResolveStream(track("soundcloud", "same-id"));
    expect(resolve.mock.calls.filter(([command]) => command === "resolve_stream").length - before).toBe(2);
  });
  test("reordering keeps the currently playing track selected", () => {
    const songs = [track("yandex", "a"), track("yandex", "b"), track("yandex", "c")];
    usePlayer.setState({ queue: songs, order: [0, 1, 2], orderPos: 1 });
    usePlayer.getState().reorderQueue(moveItem([0, 1, 2], 1, 0));
    expect(currentTrack(usePlayer.getState())?.id).toBe("b");
    expect(usePlayer.getState().orderPos).toBe(0);
    usePlayer.getState().reorderQueue([0, 0, 2]);
    expect(usePlayer.getState().order).toEqual([1, 0, 2]);
  });
  test("a failed audio start reloads a fresh stream without restarting the app", async () => {
    const before = resolve.mock.calls.filter(([command]) => command === "resolve_stream").length;
    playAudio.mockRejectedValueOnce(new Error("expired stream"));
    usePlayer.getState().playQueue([track("yandex", "fresh-recovery")]);
    for (let i = 0; i < 100 && !usePlayer.getState().playing; i++) await Bun.sleep(10);
    expect(usePlayer.getState().playing).toBe(true);
    expect(usePlayer.getState().loading).toBe(false);
    expect(usePlayer.getState().error).toBeNull();
    expect(resolve.mock.calls.filter(([command]) => command === "resolve_stream").length - before).toBe(2);
    usePlayer.setState({ playing: false, queue: [], order: [], orderPos: -1 });
  });
});

test("accent text follows the app theme without overwriting custom colors", () => {
  const settings = { ...DEFAULT_ROBLOX_CONFIG, textColor: "#123456", lyricsColor: "#654321", useAccentForText: true };
  expect(effectiveRobloxConfig(settings, "#abcdef").textColor).toBe("#abcdef");
  expect(effectiveRobloxConfig(settings, "#abcdef").lyricsColor).toBe("#abcdef");
  expect(effectiveRobloxConfig({ ...settings, useAccentForText: false }, "#abcdef").textColor).toBe("#123456");
  expect(settings.lyricsColor).toBe("#654321");
});

test("Roblox follows the global appearance and clamps invalid opacity", () => {
  expect(robloxAppearance({ bgStyle: "glass", glassOpacity: 0.3 }).glassOpacity).toBe(0.3);
  expect(robloxAppearance({ bgStyle: "dynamic", dynamicOpacity: 0.8 }).style).toBe("dynamic");
  expect(robloxAppearance({ glassOpacity: NaN, dynamicOpacity: 4, glassBlur: 100 })).toEqual({ style: "default", glassOpacity: 0.4, dynamicOpacity: 1, glassBlur: 40 });
  expect(robloxAppearance({ glassBlur: NaN }).glassBlur).toBe(20);
  expect(DEFAULT_ROBLOX_CONFIG.lyricsFollowPlayer && DEFAULT_ROBLOX_CONFIG.lyricsFaceCamera).toBe(true);
});

test("Roblox likes target the displayed song and repeated desired state is idempotent", async () => {
  const song = track("yandex", "wave-song");
  usePlayer.setState({ queue: [song], order: [0], orderPos: 0 });
  useLikes.setState({ loaded: true, yandexIds: [], yandexSet: new Set() });
  const before = resolve.mock.calls.filter(([command]) => command === "yandex_set_like").length;
  await applyRobloxLike({ trackId: "yandex:previous-song", liked: true });
  expect(resolve.mock.calls.filter(([command]) => command === "yandex_set_like").length).toBe(before);
  await Promise.all([applyRobloxLike({ trackId: "yandex:wave-song", liked: true }), applyRobloxLike({ trackId: "yandex:wave-song", liked: true })]);
  expect(useLikes.getState().isLiked(song)).toBe(true);
  expect(resolve.mock.calls.filter(([command]) => command === "yandex_set_like").length - before).toBe(1);
  expect(resolve.mock.calls.at(-1)).toEqual(["yandex_set_like", { trackId: "wave-song", like: true }]);
  await applyRobloxLike({ trackId: "yandex:wave-song", liked: false });
  expect(useLikes.getState().isLiked(song)).toBe(false);
  usePlayer.setState({ queue: [], order: [], orderPos: -1 });
});

test("copied Roblox loader uses the short HTTPS address", () => {
  expect(ROBLOX_SCRIPT).toBe('loadstring(game:HttpGet("https://yoxi-hub.fun/yoxium/connect/roblox"))()');
});

test("Game Sync dislike rejects stale/provider-mismatched tracks and coalesces repeated clicks", async () => {
  const original = usePlayer.getState().dislikeCurrent;
  let finish!: () => void;
  const dislike = mock(() => new Promise<void>((resolve) => { finish = resolve; }));
  usePlayer.setState({ queue: [track("yandex", "wave")], order: [0], orderPos: 0, wave: { seeds: ["user:onyourwave"] } as any, dislikeCurrent: dislike });
  try {
    await applyGameDislike({ trackId: "soundcloud:wave" });
    await applyGameDislike({ trackId: "yandex:old" });
    expect(dislike).toHaveBeenCalledTimes(0);
    const first = applyGameDislike({ trackId: "yandex:wave" });
    await applyGameDislike({ trackId: "yandex:wave" });
    expect(dislike).toHaveBeenCalledTimes(1);
    finish(); await first;
    usePlayer.setState({ wave: null });
    await applyGameDislike({ trackId: "yandex:wave" });
    expect(dislike).toHaveBeenCalledTimes(1);
  } finally { usePlayer.setState({ dislikeCurrent: original, wave: null, queue: [], order: [], orderPos: -1 }); }
});
