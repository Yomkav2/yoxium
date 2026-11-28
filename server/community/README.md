# Yoxium community API

Independent Python standard-library service at `/opt/yoxium-community`, systemd
unit `yoxium-community.service`, persistent SQLite in `/var/lib/yoxium-community`.
It listens only on `127.0.0.1:3417`. The two YoxiHub nginx server blocks include
`/etc/nginx/yoxium-community-locations.conf`; no Next.js/YoxiHub source changes.

Authentication delegates to the existing YoxiHub `/api/yoxium/session` over
loopback HTTP using `Authorization: Bearer`. Tokens are not stored or logged.
Successful session checks have a bounded 20-second cache. Verified invalid-token,
banned-account and removed-account responses return `401 session_expired`;
upstream downtime returns `503 session_unavailable`, and throttling returns 429.
Only successful verified identities are cached.

- `POST /api/yoxium/community/shares`: verified Premium author, one stable link
  per author/provider. Only Yandex, SoundCloud and Spotify are accepted.
- `GET /api/yoxium/community/shares/{id}`: public snapshot, no login/Premium.
- `GET /yoxium/liked/{id}`: standalone landing page with `yoxium://liked/{id}`
  launch link and instructions for importing a URL manually.
- `POST /api/yoxium/community/stats`: any verified YoxiHub account sends seconds
  per calendar day. Repeated sends and different devices use the greatest daily
  counter, avoiding duplicated history. Names and Premium badges come from the
  verified session, never from request metadata.
- `GET /api/yoxium/community/leaderboard?period=all-time|month|week&user={id}`:
  actual top 100 and optional user rank. Calendar boundaries use Europe/Moscow.
- `GET /api/yoxium/community/health`: deployment health.

Shared snapshots contain public track metadata, never provider tokens or audio
stream references. Imported playlists are local snapshots; re-importing the same
link updates that snapshot. Playback uses the recipient's normal provider access,
and SoundCloud references are re-resolved by ID. Library links are public to anyone
who has them. Spotify playback retains the application's existing matching logic.

Leaderboards contain only submitted client counters. Authenticated identity, date
validation and a 24-hour/day bound are enforced; this is not a server-verified
playback/anti-cheat system. The service does not fabricate initial listeners.
Historical data is merged on first launch after YoxiHub login, then refreshed
every five minutes and when opening the leaderboard. Logged-out users can view it.

Tests use a temporary database and loopback mock HTTP server, never production
accounts, libraries or listener data:

```sh
python3 -m unittest discover -s server/community -v
```

## Shared albums

- `POST /api/yoxium/community/albums`: Premium author publishes an online-track
  album (Yandex/SoundCloud/Spotify) identified by `sourceId`. Re-publication
  keeps its link and advances `revision`. Local audio files are rejected.
- `GET /api/yoxium/community/shares/{id}` also reads albums anonymously.
- `GET /api/yoxium/community/albums/{id}/version`: small revision/sync manifest.
- `POST /api/yoxium/community/albums/{id}/sync`: owner changes only the sync
  flag, preserving public contents. Pausing remains possible after Premium expires.
- `DELETE /api/yoxium/community/albums/{id}`: verified owner revokes publication.
- `GET /yoxium/album/{id}`: standalone styled page, native launch, cover,
  verified `/u/{discordId}` profile link and paginated track list (100/page).
- `/api/yoxium/community/covers/{sha256}.jpg`: bounded public cover files;
  client crops/compresses to 512px JPEG, server bounds dimensions and size.
- `/api/yoxium/community/assets/`: explicit font whitelist for standalone pages.

Native sync checks revisions every minute while running, including in the tray,
plus a debounced check after edits. Following recipients are read-only; disabling
follow preserves an editable copy. Author pause preserves recipients' last
contents. A deleted publication leaves recipients a detached local copy.
Images, titles and tracks are public to anyone with the link; tokens and audio
files are never uploaded. Source modules and assets deploy only to this service.
