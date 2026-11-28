import { expect, mock, test } from 'bun:test';
const premium = { discordId: '101', displayName: 'Listener', hasPremium: true };
let reloads = 0;
let status: () => Promise<unknown> = async () => null;
let invalidate: (() => void) | undefined;
const config = { config: { yoxiumUser: premium }, load: async () => { reloads++; } };
mock.module('../src/lib/config', () => ({ useConfig: { getState: () => config } }));
mock.module('../src/lib/ipc', () => ({ inTauri: true, ipc: async (command: string) => command === 'yoxium_account_status' ? status() : null }));
mock.module('@tauri-apps/api/event', () => ({ listen: async (_name: string, callback: () => void) => { invalidate = callback; return () => {}; } }));
mock.module('@tauri-apps/plugin-opener', () => ({ openUrl: async () => {} }));
const { useYoxiumAuth } = await import('../src/lib/yoxiumAuth');
const tick = () => new Promise(r => setTimeout(r, 0));
test('expired session clears cached Premium and refreshes settings', async () => {
  await useYoxiumAuth.getState().load();
  expect(useYoxiumAuth.getState().user).toBeNull();
  expect(useYoxiumAuth.getState().loaded).toBe(true);
  expect(reloads).toBe(1);
});
test('rejection rechecks the authoritative session', async () => {
  useYoxiumAuth.setState({ user: premium as any });
  invalidate!(); await tick();
  expect(useYoxiumAuth.getState().user).toBeNull();
  expect(reloads).toBe(2);
});
test('temporary network failure preserves the account', async () => {
  useYoxiumAuth.setState({ user: premium as any });
  status = async () => { throw new Error('network'); };
  await useYoxiumAuth.getState().load();
  expect(useYoxiumAuth.getState().user?.hasPremium).toBe(true);
  expect(reloads).toBe(2);
});
test('a delayed invalidation event cannot erase a newer session', async () => {
  status = async () => premium;
  invalidate!(); await tick();
  expect(useYoxiumAuth.getState().user).toEqual(premium as any);
});
test('an old status response cannot overwrite a newer successful response', async () => {
  let resolve!: (value: unknown) => void;
  status = () => new Promise(r => { resolve = r; });
  const pending = useYoxiumAuth.getState().load();
  status = async () => premium;
  await useYoxiumAuth.getState().load();
  resolve(null); await pending;
  expect(useYoxiumAuth.getState().user).toEqual(premium as any);
  expect(reloads).toBe(2);
});
