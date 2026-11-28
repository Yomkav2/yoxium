// Yoxium-only session storage. Raw bearer tokens never reach disk.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export class SessionStore {
  constructor(filename) {
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    fs.chmodSync(filename, 0o600);
    this.db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, record TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);`);
  }
  put(hash, record) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid session hash');
    this.db.prepare('INSERT INTO sessions VALUES(?,?,?) ON CONFLICT(hash) DO UPDATE SET record=excluded.record, expires=excluded.expires')
      .run(hash, JSON.stringify(record), record.expiresAt);
  }
  read(hash, { now = Date.now(), ttlMs = 30 * 86400000, touch = true } = {}) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT record,expires FROM sessions WHERE hash=?').get(hash);
      let record = row ? JSON.parse(row.record) : null;
      if (row && row.expires <= now) { this.revoke(hash); record = null; }
      if (record && touch) {
        record.lastUsedAt = now;
        record.uses = (record.uses || 0) + 1;
        record.expiresAt = now + (record.ttlMs || ttlMs);
        this.db.prepare('UPDATE sessions SET record=?,expires=? WHERE hash=?').run(JSON.stringify(record), record.expiresAt, hash);
      }
      this.db.exec('COMMIT');
      return record;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  revoke(hash) { return this.db.prepare('DELETE FROM sessions WHERE hash=?').run(hash).changes > 0; }
  prune(now = Date.now()) { this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(now); return this.size; }
  get size() { return this.db.prepare('SELECT count(*) AS count FROM sessions').get().count; }
  close() { this.db.close(); }
}

export function getSessionStore() {
  if (!global.yoxiumDurableSessionStore) {
    global.yoxiumDurableSessionStore = new SessionStore(process.env.YOXIUM_SESSION_DB || path.join(process.cwd(), 'data', 'yoxium-sessions.sqlite'));
  }
  return global.yoxiumDurableSessionStore;
}
