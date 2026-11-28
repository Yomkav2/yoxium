"""Apply the narrowly scoped Yoxium auth fix; never edit the Hub login system."""
from pathlib import Path
import sys
p = Path(sys.argv[1])
s = p.read_text(encoding='utf-8')
if 'yoxiumSessionStore.mjs' in s:
    raise SystemExit('Yoxium session patch already installed')
s = s.replace('import crypto from "crypto";', 'import crypto from "crypto";\nimport { getSessionStore } from "./yoxiumSessionStore.mjs";')
s = s.replace('const DEFAULT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;', 'const DEFAULT_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;')
s = s.replace('envNumber("YOXIUM_TOKEN_TTL_HOURS", 12)', 'envNumber("YOXIUM_TOKEN_TTL_HOURS", 30 * 24)')
s = s.replace('// 12 часов', '// 30 дней бездействия')
s = s.replace('чистые помощники без БД и без Next.js', 'помощники с постоянным хранилищем сессий без Next.js')
s = s.replace('хранятся в памяти, в БД лежит только SHA-256 хеш', 'в SQLite хранится только SHA-256 хеш')
a = s.index('function getTokenStore()'); b = s.index('function getRateBuckets()', a)
s = s[:a] + '''// Sessions survive separate API workers and server restarts. Only hashes are stored.
export function hashToken(token) {
    return crypto.createHash("sha256").update(String(token)).digest("hex");
}
export function pruneTokens(now = Date.now()) { return getSessionStore().prune(now); }
export function issueToken({ discordId, ttlMs, meta = {} }) {
    const now = Date.now();
    const lifetime = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : getYoxiumConfig().tokenTtlMs;
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = now + lifetime;
    pruneTokens(now);
    getSessionStore().put(hashToken(token), {
        discordId: String(discordId || ""), createdAt: now, expiresAt,
        lastUsedAt: now, uses: 0, ttlMs: lifetime,
        meta: { via: meta.via, redirectHost: meta.redirectHost }
    });
    return { token, expiresAt, ttlMs: lifetime };
}
export function readToken(token, { touch = true } = {}) {
    const sanitized = sanitizeTokenInput(token);
    if (!sanitized) return null;
    return getSessionStore().read(hashToken(sanitized), { ttlMs: getYoxiumConfig().tokenTtlMs, touch });
}
export function revokeToken(token) {
    const sanitized = sanitizeTokenInput(token);
    return sanitized ? getSessionStore().revoke(hashToken(sanitized)) : false;
}
export function tokenStoreSize() { return getSessionStore().size; }

''' + s[b:]
p.write_text(s, encoding='utf-8')
