# Yoxium sessions on YoxiHub (refs #49)

The integration previously kept bearer-token hashes only in a process-local Map,
with a hard 12-hour lifetime. Server restarts, separate API workers and the
12-hour deadline therefore logged users out during normal use.

`yoxiumSessionStore.mjs` stores session hashes in a private SQLite file shared by
all workers. Active use renews the inactivity deadline (30 days by default).
`YOXIUM_TOKEN_TTL_HOURS` still overrides the duration. `YOXIUM_SESSION_DB` can
set an absolute path; the default is `data/yoxium-sessions.sqlite` under the
server's working directory. Back up the database using SQLite's backup API or
stop the service before copying the database and its WAL files together.
Node 22.13+ is required for the built-in SQLite API.

Only SHA-256 hashes are stored; raw bearer tokens are never persisted by this
module. Logout revocation is immediately visible across workers. The existing
YoxiHub account lookup, bans and Premium checks still run on the server.
Explicit revocation is never bypassed, and database errors are server errors,
not false claims that a valid token is unknown.

Install the module beside `lib/yoxiumCore.js`, then apply
`python3 patch-core.py /path/to/lib/yoxiumCore.js`. The patch is intentionally
restricted to Yoxium's session helpers. Build in a separate staging directory,
verify the build before switching `.next`, preserve rollback copies, and restart
the service with its original working directory so the database path stays stable.

Run `node --test server/yoxihub/session-store.test.mjs` for restart, expiry,
permissions and cross-worker revocation tests.

Tokens already forgotten by the old in-memory implementation cannot be recovered
securely: the server no longer has the token-to-account binding. Those sessions
need one new login. Sessions issued by this implementation survive restarts.
