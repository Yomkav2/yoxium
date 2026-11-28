import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
// Exercise the actual injected script, including Rust's format! brace escaping.
const rust = readFileSync(new URL('../src-tauri/src/commands.rs', import.meta.url), 'utf8');
const template = rust.slice(rust.indexOf('pub(crate) fn spotify_auth_script')).match(/r#"([\s\S]*?)"#/)![1];
const script = template.replaceAll('{{','{').replaceAll('}}','}').replaceAll('{port}','12345').replaceAll('{callback}','sp-refresh/test-nonce');
function fixture() {
  const reports: string[] = [];
  const queries: any[] = [];
  const context: any = {
    Headers, location: {hostname:'open.spotify.com'},
    setInterval: () => {}, setTimeout: () => {},
    Image: class {set src(value: string) { reports.push(value); }},
    XMLHttpRequest: class {setRequestHeader(){} send(){}},
    fetch: async (_url: string, init: any) => {
      if (init?.body) {queries.push(init); return {json: async () => ({data:{me:{profile:{username:'listener',name:'Listener'}}}})};}
      return {};
    },
  };
  context.window = context;
  new Function(...Object.keys(context), script)(...Object.values(context));
  return {context,reports,queries};
}
const token = 'BQ' + 'x'.repeat(100);
test('fetch captures both Spotify bearer and client-token after validating a real profile', async () => {
  const {context,reports,queries} = fixture();
  await context.fetch('/player',{headers:{Authorization:'Bearer '+token,'client-token':'test-client'}});
  await new Promise(r=>setTimeout(r,0));
  expect(queries[0].headers['client-token']).toBe('test-client');
  expect(new URL(reports[0]).searchParams.get('token')).toBe(token);
  expect(new URL(reports[0]).pathname).toBe('/sp-refresh/test-nonce');
});
test('XHR waits for send so client-token is captured regardless of header order', async () => {
  const {context,reports,queries} = fixture();
  const xhr = new context.XMLHttpRequest();
  xhr.setRequestHeader('Authorization','Bearer '+token);
  xhr.setRequestHeader('Client-Token','test-client');
  expect(queries.length).toBe(0);
  xhr.send(); await new Promise(r=>setTimeout(r,0));
  expect(queries[0].headers['client-token']).toBe('test-client');
  expect(reports.length).toBe(1);
});
