import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { SessionStore } from './yoxiumSessionStore.mjs';
const hash = createHash('sha256').update('test-only-bearer-token').digest('hex');
function fixture(fn) { const dir = mkdtempSync(join(tmpdir(), 'yoxium-session-')); try { fn(join(dir,'sessions.sqlite')); } finally { rmSync(dir,{recursive:true,force:true}); } }
test('session survives process restart; only hash is on disk and permissions are private', () => fixture(file => {
  let store = new SessionStore(file);
  store.put(hash, {discordId:'test',createdAt:1,expiresAt:10000,uses:0,ttlMs:5000}); store.close();
  const result = spawnSync(process.execPath,['--input-type=module','-e',`import {SessionStore} from ${JSON.stringify(new URL('./yoxiumSessionStore.mjs',import.meta.url).href)}; const s=new SessionStore(process.argv[1]); console.log(s.read(process.argv[2],{now:5000,ttlMs:5000}).discordId); s.close();`,file,hash],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr); assert.equal(result.stdout.trim(),'test');
  // Windows reports POSIX mode bits from the default ACL, not chmod's private
  // mode. The test directory inherits the current user's private ACL there.
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777,0o600);
  assert.equal(readFileSync(file).includes(Buffer.from('test-only-bearer-token')),false);
}));
test('active sessions extend across the former 12-hour cutoff and expire after inactivity', () => fixture(file => {
 const ttl=30*86400000, store=new SessionStore(file); store.put(hash,{discordId:'test',expiresAt:ttl,ttlMs:ttl});
 assert.equal(store.read(hash,{now:ttl-1,ttlMs:ttl}).expiresAt,2*ttl-1);
 assert.ok(store.read(hash,{now:ttl+1,ttlMs:ttl}));
 assert.equal(store.read(hash,{now:3*ttl,ttlMs:ttl}),null); store.close();
}));
test('revocation is shared across workers and cannot be undone by a later touch', () => fixture(file => {
 const a=new SessionStore(file),b=new SessionStore(file); a.put(hash,{discordId:'test',expiresAt:10000,ttlMs:5000});
 assert.ok(b.read(hash,{now:1,ttlMs:5000})); assert.equal(a.revoke(hash),true);
 assert.equal(b.read(hash,{now:2,ttlMs:5000}),null); a.close();b.close();
}));
