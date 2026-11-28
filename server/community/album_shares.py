"""Album publishing and cover storage, independent of YoxiHub source."""
import base64
import hashlib
import json
import re
import secrets
import time
from pathlib import Path

SCHEMA = """CREATE TABLE IF NOT EXISTS album_shares(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, source_id TEXT NOT NULL,
 title TEXT NOT NULL, tracks TEXT NOT NULL, cover TEXT, author TEXT NOT NULL,
 revision INTEGER NOT NULL, sync INTEGER NOT NULL, updated INTEGER NOT NULL,
 UNIQUE(owner,source_id));"""


def author(account):
    from urllib.parse import urlsplit, urlunsplit
    identity = str(account['discordId'])
    avatar = None
    try:
        candidate = urlsplit(account.get('avatar') or '')
        if candidate.scheme == 'https' and candidate.hostname in ('cdn.discordapp.com', 'media.discordapp.net', 'yoxi-hub.fun', 'www.yoxi-hub.fun', 'i.ibb.co') and candidate.username is None and candidate.password is None:
            avatar = urlunsplit(candidate._replace(query='', fragment=''))
    except ValueError:
        pass
    return {'id': identity, 'name': str(account.get('displayName') or account.get('username') or 'Listener')[:100],
            'avatar': avatar, 'profileUrl': 'https://yoxi-hub.fun/u/' + identity}


def jpeg_size(data):
    if not data.startswith(b'\xff\xd8') or not data.endswith(b'\xff\xd9'):
        return None
    offset = 2
    while offset + 4 < len(data):
        if data[offset] != 255:
            return None
        while offset < len(data) and data[offset] == 255:
            offset += 1
        marker = data[offset]
        offset += 1
        if marker in (0xD8, 0xD9):
            continue
        length = int.from_bytes(data[offset:offset + 2], 'big')
        if length < 2 or offset + length > len(data):
            return None
        if marker in (0xC0, 0xC1, 0xC2) and length >= 8:
            height = int.from_bytes(data[offset + 3:offset + 5], 'big')
            width = int.from_bytes(data[offset + 5:offset + 7], 'big')
            return width, height
        if marker == 0xDA:
            return None
        offset += length
    return None


def cover(service, value, clean_cover, error):
    if value is None:
        return None
    if not isinstance(value, str):
        raise error(400, 'invalid_cover')
    prefix = 'data:image/jpeg;base64,'
    if value.startswith(prefix):
        if len(value) > 700000:
            raise error(413, 'cover_too_large')
        try:
            data = base64.b64decode(value[len(prefix):], validate=True)
        except ValueError:
            raise error(400, 'invalid_cover') from None
        size = jpeg_size(data)
        if not size or not all(0 < dimension <= 1024 for dimension in size) or len(data) > 512000:
            raise error(400, 'invalid_cover')
        digest = hashlib.sha256(data).hexdigest()
        directory = Path(service.database).parent / 'covers'
        directory.mkdir(exist_ok=True)
        destination = directory / (digest + '.jpg')
        if not destination.exists():
            temporary = directory / (digest + '.' + secrets.token_hex(6) + '.tmp')
            temporary.write_bytes(data)
            temporary.replace(destination)
        return 'https://yoxi-hub.fun/api/yoxium/community/covers/' + digest + '.jpg'
    if re.fullmatch(r'https://(?:www\.)?yoxi-hub\.fun/api/yoxium/community/covers/[a-f0-9]{64}\.jpg', value):
        return value
    return clean_cover(value)


def publish(service, account, body, clean_tracks, clean_cover, error):
    if account.get('hasPremium') is not True:
        raise error(403, 'premium_required')
    source = body.get('sourceId')
    title = body.get('title')
    sync = body.get('syncEnabled', False)
    raw = body.get('tracks')
    if not isinstance(source, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', source):
        raise error(400, 'invalid_album')
    if not isinstance(title, str) or not title.strip() or len(title) > 200 or not isinstance(sync, bool):
        raise error(400, 'invalid_album')
    if not isinstance(raw, list) or len(raw) > 20000:
        raise error(400, 'invalid_tracks')
    tracks, seen = [], set()
    for track in raw:
        if not isinstance(track, dict) or track.get('provider') not in ('yandex', 'soundcloud', 'spotify'):
            raise error(400, 'local_tracks_not_shareable')
        clean = clean_tracks(track['provider'], [track])[0]
        key = (clean['provider'], clean['id'])
        if key not in seen:
            tracks.append(clean)
            seen.add(key)
    image = cover(service, body.get('cover'), clean_cover, error)
    metadata = author(account)
    with service.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        previous = db.execute('SELECT id,revision FROM album_shares WHERE owner=? AND source_id=?', (account['discordId'], source)).fetchone()
        identity = previous['id'] if previous else secrets.token_urlsafe(16)
        revision = previous['revision'] + 1 if previous else 1
        db.execute('''INSERT INTO album_shares VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner,source_id)
          DO UPDATE SET title=excluded.title,tracks=excluded.tracks,cover=excluded.cover,author=excluded.author,
          revision=excluded.revision,sync=excluded.sync,updated=excluded.updated''',
          (identity, account['discordId'], source, title.strip(), json.dumps(tracks, ensure_ascii=False), image,
           json.dumps(metadata, ensure_ascii=False), revision, int(sync), int(time.time())))
    return {'id': identity, 'url': 'https://yoxi-hub.fun/yoxium/album/' + identity, 'revision': revision, 'ownerId': account['discordId']}


def read(service, identity, error, version_only=False):
    if not re.fullmatch(r'[A-Za-z0-9_-]{22}', identity):
        raise error(404, 'not_found')
    fields = 'id,revision,sync' if version_only else '*'
    with service.connect() as db:
        row = db.execute('SELECT ' + fields + ' FROM album_shares WHERE id=?', (identity,)).fetchone()
    if not row:
        raise error(404, 'not_found')
    result = {'id': identity, 'revision': row['revision'], 'syncEnabled': bool(row['sync'])}
    if not version_only:
        result.update({'kind': 'album', 'provider': 'mixed', 'title': row['title'], 'cover': row['cover'],
                       'author': json.loads(row['author']), 'tracks': json.loads(row['tracks']), 'updatedAt': row['updated']})
    return result


def delete(service, account, identity, error):
    with service.connect() as db:
        row = db.execute('SELECT owner FROM album_shares WHERE id=?', (identity,)).fetchone()
        if not row:
            return {'ok': True}
        if row['owner'] != account['discordId']:
            raise error(403, 'album_owner_required')
        db.execute('DELETE FROM album_shares WHERE id=?', (identity,))
    return {'ok': True}


def set_sync(service, account, identity, body, error):
    enabled = body.get('syncEnabled')
    if not isinstance(enabled, bool):
        raise error(400, 'invalid_album')
    if enabled and account.get('hasPremium') is not True:
        raise error(403, 'premium_required')
    with service.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT owner,revision FROM album_shares WHERE id=?', (identity,)).fetchone()
        if not row:
            raise error(404, 'not_found')
        if row['owner'] != account['discordId']:
            raise error(403, 'album_owner_required')
        revision = row['revision'] + 1
        db.execute('UPDATE album_shares SET sync=?,revision=?,updated=? WHERE id=?', (int(enabled), revision, int(time.time()), identity))
    return {'id': identity, 'url': 'https://yoxi-hub.fun/yoxium/album/' + identity, 'ownerId': account['discordId'], 'revision': revision}
