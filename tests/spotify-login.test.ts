import { expect, mock, test } from 'bun:test';
let token: string | null = null;
let reloads = 0;
const config = {
  config: {},
  load: async () => { reloads++; config.config = { spotifyToken: token }; },
  update: async () => { throw new Error('Frontend must not overwrite provider credentials'); },
};
const user = {id:'listener',displayName:'Listener'};
mock.module('../src/lib/config', () => ({useConfig:{getState:()=>config}}));
mock.module('../src/lib/ipc', () => ({ipc:async (command:string)=> {
  if(command === 'spotify_login') {token='verified-bearer';return user;}
  if(command === 'spotify_status') return user;
  if(command === 'spotify_logout') {token=null;return;}
}}));
const { useSpotify, useLibrary } = await import('../src/lib/library');
useLibrary.setState({load: async () => {}});
test('cookie login keeps the backend verified token instead of saving raw input',async()=> {
  await useSpotify.getState().login('sp_dc=test-cookie');
  expect(config.config).toEqual({spotifyToken:'verified-bearer'});
  expect(useSpotify.getState().user).toEqual(user as any);
});
test('browser login refresh reloads the saved config before likes are loaded',async()=> {
  token='browser-token';await useSpotify.getState().refresh();
  expect(config.config).toEqual({spotifyToken:'browser-token'});
  expect(reloads).toBe(2);
});
test('logout reloads the cleared backend session',async()=> {
  await useSpotify.getState().logout();
  expect(config.config).toEqual({spotifyToken:null});
  expect(useSpotify.getState().user).toBeNull();
});
