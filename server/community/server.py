"""Standalone Yoxium API. Uses YoxiHub session HTTP API; never imports its code."""
import album_shares
import landing
import datetime as dt
import html
import ipaddress
import json
import math
import os
import re
import secrets
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zoneinfo import ZoneInfo

PREFIX = "/api/yoxium/community"
ID = re.compile(r"[A-Za-z0-9_-]{22}\Z")
PROVIDERS = {"yandex", "soundcloud", "spotify"}
MAX_BODY = 16 * 1024 * 1024
TZ = ZoneInfo("Europe/Moscow")


class ApiError(Exception):
    def __init__(self, status, code):
        self.status, self.code = status, code


def clean_url(value):
    if not isinstance(value, str) or len(value) > 2048:
        return None
    try:
        parsed = urllib.parse.urlsplit(value)
    except ValueError:
        return None
    return urllib.parse.urlunsplit(parsed._replace(query="", fragment="")) if parsed.scheme == "https" and parsed.hostname and parsed.username is None and parsed.password is None else None


def cover_url(value):
    value = clean_url(value)
    if not value:
        return None
    host = urllib.parse.urlsplit(value).hostname.lower()
    allowed = ("yandex.net", "yandex.ru", "sndcdn.com", "scdn.co", "spotifycdn.com", "spotifycdn.net")
    return value if any(host == domain or host.endswith("." + domain) for domain in allowed) else None


def clean_tracks(provider, tracks):
    if not isinstance(provider, str) or provider not in PROVIDERS or not isinstance(tracks, list) or not tracks or len(tracks) > 20000:
        raise ApiError(400, "invalid_tracks")
    result, seen = [], set()
    for track in tracks:
        if not isinstance(track, dict) or track.get("provider") != provider:
            raise ApiError(400, "mixed_providers")
        track_id = track.get("id", "")
        if not isinstance(track_id, str) or not re.fullmatch(r"[A-Za-z0-9:_-]{1,128}", track_id):
            raise ApiError(400, "invalid_track_id")
        if track_id in seen:
            continue
        seen.add(track_id)
        title, artist = track.get("title"), track.get("artist")
        if not isinstance(title, str) or not isinstance(artist, str):
            raise ApiError(400, "invalid_track")
        duration = track.get("durationMs", 0)
        if isinstance(duration, bool) or not isinstance(duration, (int, float)) or not math.isfinite(duration):
            duration = 0
        result.append({"id": track_id, "provider": provider, "title": title[:1000],
                       "artist": artist[:500], "durationMs": max(0, min(86400000, int(duration))),
                       "cover": cover_url(track.get("cover")),
                       "permalink": clean_url(track.get("permalink")),
                       "streamRef": {"shared": True}, "artists": [], "liked": False})
    return result


class Service:
    def __init__(self, database, session_url):
        self.database, self.session_url = database, session_url
        self.lock = threading.RLock()
        self.cache, self.rates = OrderedDict(), OrderedDict()
        self.premium_cache = {}
        with self.connect() as db:
            db.executescript("""
              PRAGMA journal_mode=WAL;
              CREATE TABLE IF NOT EXISTS listeners(id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT, premium INTEGER NOT NULL);
              CREATE TABLE IF NOT EXISTS days(user TEXT NOT NULL, day TEXT NOT NULL, seconds REAL NOT NULL, PRIMARY KEY(user,day));
              CREATE INDEX IF NOT EXISTS days_period ON days(day,user);
              CREATE TABLE IF NOT EXISTS shares(id TEXT PRIMARY KEY, owner TEXT NOT NULL, provider TEXT NOT NULL, title TEXT NOT NULL, tracks TEXT NOT NULL, updated INTEGER NOT NULL, UNIQUE(owner,provider));
            """)
            db.executescript(album_shares.SCHEMA)
            if "author" not in {row[1] for row in db.execute("PRAGMA table_info(shares)")}:
                db.execute("ALTER TABLE shares ADD COLUMN author TEXT")

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.database, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def rate(self, key, maximum=120):
        with self.lock:
            now = time.monotonic()
            started, count = self.rates.pop(key, (now, 0))
            if now - started > 60:
                started, count = now, 0
            self.rates[key] = (started, count + 1)
            while len(self.rates) > 10000:
                self.rates.popitem(last=False)
            if count >= maximum:
                raise ApiError(429, "rate_limited")

    def active_premium(self, user_id, stored_status, force_check=False):
        """Refresh stored badge state using YoxiHub's expiry-aware profile check."""
        if not stored_status and not force_check:
            return False
        now = time.monotonic()
        with self.lock:
            cached = self.premium_cache.get(user_id)
            if cached and cached[0] > now:
                return cached[1]

        parsed = urllib.parse.urlsplit(self.session_url)
        profile_url = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, "/api/user/profile/" + urllib.parse.quote(user_id, safe=""), "", ""))
        request = urllib.request.Request(profile_url, headers={"Host": "www.yoxi-hub.fun"})
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                profile = json.load(response)
            premium_info = profile.get("premium") if isinstance(profile, dict) else None
            status = profile.get("isPremium") is True or (isinstance(premium_info, dict) and premium_info.get("premium") is True)
        except (urllib.error.URLError, TimeoutError, ValueError, OSError):
            # Keep the last synced value during a short YoxiHub outage.
            status = bool(stored_status)

        with self.lock:
            self.premium_cache[user_id] = (time.monotonic() + 30, status)
            if len(self.premium_cache) > 2048:
                expired = [key for key, value in self.premium_cache.items() if value[0] <= time.monotonic()]
                for key in expired:
                    self.premium_cache.pop(key, None)
        return status

    def authenticate(self, token):
        if not re.fullmatch(r"[A-Za-z0-9_-]{20,512}", token):
            raise ApiError(401, "login_required")
        import hashlib
        key = hashlib.sha256(token.encode()).hexdigest()
        self.rate("token:" + key, 20)
        with self.lock:
            cached = self.cache.get(key)
            if cached and cached[0] > time.monotonic():
                return cached[1]
        request = urllib.request.Request(self.session_url, headers={"Authorization": "Bearer " + token, "Host": "www.yoxi-hub.fun"})
        try:
            with urllib.request.urlopen(request, timeout=8) as response:
                account = json.load(response)
        except urllib.error.HTTPError as error:
            try:
                code = json.loads(error.read(4096)).get("error")
            except (ValueError, AttributeError):
                code = None
            finally:
                error.close()
            if error.code in (401, 403, 404) and code in ("invalid_token", "missing_token", "account_banned", "account_not_found"):
                raise ApiError(401, "session_expired") from None
            if error.code == 429:
                raise ApiError(429, "rate_limited") from None
            raise ApiError(503, "session_unavailable") from None
        except (OSError, ValueError):
            raise ApiError(503, "session_unavailable") from None
        if not isinstance(account, dict) or not re.fullmatch(r"\d{1,32}", str(account.get("discordId", ""))):
            raise ApiError(401, "invalid_session")
        with self.lock:
            self.cache[key] = (time.monotonic() + 20, account)
            while len(self.cache) > 128:
                self.cache.popitem(last=False)
        return account

    def publish(self, account, body):
        if account.get("hasPremium") is not True:
            raise ApiError(403, "premium_required")
        provider = body.get("provider")
        tracks = clean_tracks(provider, body.get("tracks"))
        title = "Liked by " + str(account.get("displayName") or account.get("username") or "Listener")[:100]
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            existing = db.execute("SELECT id FROM shares WHERE owner=? AND provider=?", (account["discordId"], provider)).fetchone()
            share_id = existing["id"] if existing else secrets.token_urlsafe(16)
            db.execute("INSERT INTO shares(id,owner,provider,title,tracks,updated,author) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner,provider) DO UPDATE SET title=excluded.title,tracks=excluded.tracks,updated=excluded.updated,author=excluded.author",
                       (share_id, account["discordId"], provider, title, json.dumps(tracks, ensure_ascii=False), int(time.time()), json.dumps(album_shares.author(account), ensure_ascii=False)))
        return {"id": share_id, "url": "https://yoxi-hub.fun/yoxium/liked/" + share_id, "trackCount": len(tracks)}

    def share(self, share_id):
        if not ID.fullmatch(share_id):
            raise ApiError(404, "not_found")
        with self.connect() as db:
            row = db.execute("SELECT id,owner,provider,title,tracks,updated,author FROM shares WHERE id=?", (share_id,)).fetchone()
        if not row:
            return album_shares.read(self, share_id, ApiError)
        tracks = json.loads(row["tracks"])
        author = json.loads(row["author"]) if row["author"] else album_shares.author({"discordId": row["owner"], "displayName": row["title"].removeprefix("Liked by ")})
        return {"id": row["id"], "kind": "liked", "provider": row["provider"], "title": row["title"], "cover": tracks[0].get("cover") if tracks else None, "author": author, "revision": row["updated"], "syncEnabled": False, "updatedAt": row["updated"], "tracks": tracks}

    def sync(self, account, body):
        days = body.get("days")
        if not isinstance(days, dict) or len(days) > 10000:
            raise ApiError(400, "invalid_stats")
        today = dt.datetime.now(TZ).date()
        entries = []
        for day, seconds in days.items():
            try:
                date = dt.date.fromisoformat(day)
            except (ValueError, TypeError):
                raise ApiError(400, "invalid_day") from None
            if date.isoformat() != day or date < dt.date(2000, 1, 1) or date > today + dt.timedelta(days=1):
                raise ApiError(400, "invalid_day")
            if isinstance(seconds, bool) or not isinstance(seconds, (int, float)) or not math.isfinite(seconds) or not 0 <= seconds <= 86400:
                raise ApiError(400, "invalid_seconds")
            entries.append((account["discordId"], day, seconds))
        with self.connect() as db:
            db.execute("INSERT INTO listeners VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,avatar=excluded.avatar,premium=excluded.premium",
                       (account["discordId"], str(account.get("displayName") or account.get("username") or "Listener")[:100], clean_url(account.get("avatar")), int(account.get("hasPremium") is True)))
            db.executemany("INSERT INTO days VALUES(?,?,?) ON CONFLICT(user,day) DO UPDATE SET seconds=MAX(days.seconds,excluded.seconds)", entries)
        return {"ok": True}

    def leaderboard(self, timeframe, user_id=None):
        today = dt.datetime.now(TZ).date()
        starts = {
            "all-time": "2000-01-01",
            "day": today.isoformat(),
            "week": (today - dt.timedelta(days=today.weekday())).isoformat(),
            "month": today.replace(day=1).isoformat(),
            "year": today.replace(month=1, day=1).isoformat(),
        }
        if timeframe not in starts:
            raise ApiError(400, "invalid_period")
        with self.connect() as db:
            rows = db.execute("""WITH totals AS (SELECT l.id,l.name,l.avatar,l.premium,COALESCE(SUM(d.seconds),0) AS seconds
              FROM listeners l JOIN days d ON d.user=l.id AND d.day>=? AND d.day<=?
              GROUP BY l.id HAVING seconds>0), ranked AS (SELECT *,ROW_NUMBER() OVER(ORDER BY seconds DESC,id ASC) AS rank FROM totals)
              SELECT * FROM ranked WHERE rank<=100 OR id=? ORDER BY rank""", (starts[timeframe], today.isoformat(), user_id)).fetchall()
        def entry(row):
            # Always check the signed-in user's live status, even if an earlier
            # sync stored a stale false value. Other users are checked when the
            # community sync marks them as premium.
            premium = self.active_premium(row["id"], row["premium"], force_check=row["id"] == user_id)
            return {"id": row["id"], "name": row["name"], "avatar": row["avatar"], "hasPremium": premium, "badge": "Premium" if premium else None, "seconds": row["seconds"], "rank": row["rank"]}
        return {"users": [entry(row) for row in rows if row["rank"] <= 100],
                "me": next((entry(row) for row in rows if row["id"] == user_id), None),
                "timeframe": timeframe, "timezone": "Europe/Moscow"}


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *_):
        pass  # Tokens and shared-library contents must never reach access logs.

    def send(self, status, body, content_type="application/json; charset=utf-8"):
        data = json.dumps(body, ensure_ascii=False).encode() if isinstance(body, dict) else body if isinstance(body, bytes) else body.encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'none'; img-src 'self' https: data:; font-src 'self'; style-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.handle_request(False)

    def do_POST(self):
        self.handle_request(True)

    def do_DELETE(self):
        self.handle_request(True)

    def handle_request(self, mutation):
        try:
            service = self.server.service
            # This is only a traffic limit key; identity always comes from the
            # verified session. All connections to this service are loopback.
            peer = self.headers.get("CF-Connecting-IP") or self.headers.get("X-Real-IP") or self.client_address[0]
            try:
                peer = str(ipaddress.ip_address(peer))
            except ValueError:
                peer = self.client_address[0]
            service.rate("ip:" + peer, 6000 if ipaddress.ip_address(peer).is_loopback else 600)
            url = urllib.parse.urlsplit(self.path)
            path, query = url.path, urllib.parse.parse_qs(url.query)
            if not mutation:
                if path == PREFIX + "/health":
                    return self.send(200, {"ok": True, "service": "yoxium-community"})
                if path == PREFIX + "/leaderboard":
                    return self.send(200, service.leaderboard(query.get("period", ["all-time"])[0], query.get("user", [None])[0]))
                if path.startswith(PREFIX + "/assets/"):
                    from pathlib import Path
                    name = path.removeprefix(PREFIX + "/assets/")
                    types = {"SyncopateRus.ttf": "font/ttf", "Inter-latin.woff2": "font/woff2", "Inter-cyrillic.woff2": "font/woff2"}
                    if name not in types: raise ApiError(404, "not_found")
                    return self.send(200, (Path(__file__).parent / "assets" / name).read_bytes(), types[name])
                if path.startswith(PREFIX + "/covers/"):
                    filename = path.removeprefix(PREFIX + "/covers/")
                    if not re.fullmatch(r"[a-f0-9]{64}\.jpg", filename):
                        raise ApiError(404, "not_found")
                    from pathlib import Path
                    file = Path(service.database).parent / "covers" / filename
                    if not file.is_file(): raise ApiError(404, "not_found")
                    return self.send(200, file.read_bytes(), "image/jpeg")
                if path.startswith(PREFIX + "/albums/") and path.endswith("/version"):
                    return self.send(200, album_shares.read(service, path[len(PREFIX + "/albums/"):-len("/version")], ApiError, True))
                if path.startswith(PREFIX + "/shares/"):
                    return self.send(200, service.share(path.removeprefix(PREFIX + "/shares/")))
                if path.startswith(("/yoxium/liked/", "/yoxium/album/")):
                    shared = service.share(path.rsplit("/", 1)[-1])
                    return self.send(200, landing.page(shared, query), "text/html; charset=utf-8")
                raise ApiError(404, "not_found")
            changing_sync = self.command == "POST" and path.startswith(PREFIX + "/albums/") and path.endswith("/sync")
            deleting_album = self.command == "DELETE" and path.startswith(PREFIX + "/albums/")
            if path not in (PREFIX + "/shares", PREFIX + "/stats", PREFIX + "/albums") and not deleting_album and not changing_sync:
                raise ApiError(404, "not_found")
            auth = self.headers.get("Authorization", "")
            account = service.authenticate(auth[7:] if auth.startswith("Bearer ") else "")
            if deleting_album:
                return self.send(200, album_shares.delete(service, account, path.removeprefix(PREFIX + "/albums/"), ApiError))
            if self.command != "POST": raise ApiError(405, "method_not_allowed")
            if path.endswith(("/shares", "/albums")) and account.get("hasPremium") is not True:
                raise ApiError(403, "premium_required")
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                raise ApiError(400, "invalid_body") from None
            if not 0 < length <= MAX_BODY:
                raise ApiError(413, "body_too_large")
            self.connection.settimeout(15)
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ApiError(400, "invalid_body")
            if changing_sync:
                return self.send(200, album_shares.set_sync(service, account, path[len(PREFIX + "/albums/"):-len("/sync")], body, ApiError))
            result = album_shares.publish(service, account, body, clean_tracks, cover_url, ApiError) if path.endswith("/albums") else service.publish(account, body) if path.endswith("/shares") else service.sync(account, body)
            self.send(200, result)
        except ApiError as error:
            self.send(error.status, {"error": error.code})
        except (ValueError, OSError):
            self.send(400, {"error": "invalid_request"})
        except Exception:
            self.send(500, {"error": "internal_error"})


if __name__ == "__main__":
    service = Service(os.environ.get("YOXIUM_DB", "/var/lib/yoxium-community/community.sqlite3"), os.environ.get("YOXIUM_SESSION_URL", "http://127.0.0.1:3001/api/yoxium/session"))
    server = ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("YOXIUM_PORT", "3417"))), Handler)
    server.service = service
    server.serve_forever()
