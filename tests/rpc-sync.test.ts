import { expect, mock, test } from "bun:test";

const playerListeners = new Set<() => void>();
const configListeners = new Set<() => void>();
const intervals: (() => void)[] = [];
const config = { discordRpcEnabled: true, discordRpcTranslate: false };
const state: any = { track: null, playing: false, loading: false, duration: 0, position: 0, wave: null, context: null };
const sent: any[] = [];
let hold: Promise<void> | undefined;
let inFlight = 0;
let peakInFlight = 0;
const send = mock(async (_cmd: string, args: any) => {
  inFlight++;
  peakInFlight = Math.max(peakInFlight, inFlight);
  sent.push(structuredClone(args.rpcState));
  await hold;
  inFlight--;
});
mock.module("../src/lib/config", () => ({ useConfig: { getState: () => ({ config }), subscribe: (fn: () => void) => configListeners.add(fn) } }));
mock.module("../src/lib/player", () => ({ usePlayer: { getState: () => state, subscribe: (fn: () => void) => playerListeners.add(fn) }, currentTrack: (s: any) => s.track }));
mock.module("../src/lib/ipc", () => ({ inTauri: true, ipc: send }));
Object.assign(globalThis, {
  window: { location: { hash: "#/mini-player" } },
  setInterval: (fn: () => void) => { intervals.push(fn); return 1; },
});
const { startRpcSync, syncRpc } = await import("../src/lib/rpc");
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const change = (patch: any) => { Object.assign(state, patch); playerListeners.forEach((fn) => fn()); };
const track = (id: string, provider = "soundcloud") => ({ id, provider, title: id, artist: "Artist", durationMs: 180000, cover: null });

test("mini-player cannot start or publish Discord presence", async () => {
  startRpcSync(); syncRpc();
  await flush();
  expect(sent).toHaveLength(0);
  expect(playerListeners.size).toBe(0);
  window.location.hash = "#/";
  startRpcSync(); startRpcSync();
  await flush();
  expect(sent.at(-1).track).toBeNull();
  expect(playerListeners.size).toBe(1);
  expect(intervals).toHaveLength(1);
});

test("pause, resume, metadata, provider identity and paused seek are reported", async () => {
  change({ track: track("A"), duration: 180, playing: true, position: 10 });
  await flush();
  expect(sent.at(-1).track.playing).toBe(true);
  change({ playing: false }); await flush();
  expect(sent.at(-1).track.playing).toBe(false);
  change({ position: 50 }); await flush();
  expect(sent.at(-1).track.positionSec).toBe(50);
  change({ playing: true }); await flush();
  expect(sent.at(-1).track.playing).toBe(true);
  const count = sent.length;
  change({ track: track("A", "yandex") }); await flush();
  expect(sent.length).toBe(count + 1);
  change({ track: { ...track("A", "yandex"), title: "Updated", cover: "https://example.com/a.jpg" }, context: "New playlist" });
  await flush();
  expect(sent.at(-1).track.title).toBe("Updated");
  expect(sent.at(-1).track.context).toBe("New playlist");
});

test("slow IPC never reorders updates and skips superseded tracks", async () => {
  let release!: () => void;
  hold = new Promise<void>((resolve) => { release = resolve; });
  change({ track: track("Slow") }); await flush();
  const count = sent.length;
  change({ track: track("Old"), playing: false });
  change({ track: track("Final"), playing: true });
  await flush();
  expect(sent.length).toBe(count);
  hold = undefined; release(); await flush();
  expect(peakInFlight).toBe(1);
  expect(sent.length).toBe(count + 1);
  expect(sent.at(-1).track.title).toBe("Final");
  expect(sent.at(-1).track.playing).toBe(true);
});

test("disabled RPC retains current state and heartbeat repairs a missed update", async () => {
  config.discordRpcEnabled = false;
  configListeners.forEach((fn) => fn());
  change({ track: track("While disabled"), playing: false });
  await flush();
  expect(sent.at(-1).track.title).toBe("While disabled");
  config.discordRpcEnabled = true;
  configListeners.forEach((fn) => fn()); await flush();
  expect(sent.at(-1).track.title).toBe("While disabled");
  const count = sent.length;
  intervals[0](); await flush();
  expect(sent.length).toBe(count + 1);
  window.location.hash = "#/mini-player";
  syncRpc(); await flush();
  expect(sent.length).toBe(count + 1);
  window.location.hash = "#/";
});
