"""Small, escaped, paginated public album pages. No framework or inline scripts."""
import html
import math
from urllib.parse import urlencode


def esc(value):
    return html.escape(str(value or ''), quote=True)


STYLE = '''@font-face{font-family:Title;src:url('/api/yoxium/community/assets/SyncopateRus.ttf') format('truetype');font-display:swap}@font-face{font-family:Inter;src:url('/api/yoxium/community/assets/Inter-latin.woff2') format('woff2');font-weight:100 900;font-display:swap;unicode-range:U+0000-00FF,U+2000-206F}@font-face{font-family:Inter;src:url('/api/yoxium/community/assets/Inter-cyrillic.woff2') format('woff2');font-weight:100 900;font-display:swap;unicode-range:U+0400-052F,U+2116}*{box-sizing:border-box}body{margin:0;background:#000;color:#f5f5f5;font:15px/1.5 Inter,system-ui,sans-serif}main{max-width:1000px;margin:0 auto;padding:36px 24px 64px}a{color:inherit;text-decoration:none}header{display:flex;gap:32px;align-items:end;padding:28px 0 32px;border-bottom:1px solid #ffffff1a}.cover{width:240px;aspect-ratio:1;border-radius:20px;background:#151515;object-fit:cover;flex-shrink:0;display:grid;place-items:center;color:#777}.cover svg{width:70px;height:70px}.info{min-width:0;flex:1}.brand{color:#888;font-size:12px;font-weight:700;letter-spacing:.2em}.kind{color:#999;font-size:11px;letter-spacing:.14em;text-transform:uppercase}h1{font-family:Title,system-ui,sans-serif;font-size:clamp(24px,4vw,44px);line-height:1.15;letter-spacing:.035em;text-transform:uppercase;overflow-wrap:anywhere;margin:12px 0 18px}.author{display:inline-flex;gap:10px;align-items:center;color:#aaa}.avatar{width:32px;height:32px;border-radius:50%;background:#191919;object-fit:cover}.author strong{color:#fff}.actions{display:flex;flex-wrap:wrap;gap:10px;margin:22px 0 12px}.button{display:inline-flex;align-items:center;justify-content:center;padding:11px 18px;border:1px solid #ffffff24;border-radius:12px;background:#161616;font-weight:600}.primary{background:linear-gradient(#b81d1d,#7f1111);border-color:#e12d2d88;box-shadow:inset 0 1px #ffffff44}.button:hover{border-color:#ffffff55}.muted{color:#888;font-size:13px}.status{color:#bbb;font-size:12px;margin:10px 0}.tracks{padding-top:26px}table{width:100%;border-collapse:collapse}td{padding:10px 8px;border-bottom:1px solid #ffffff0a;vertical-align:middle}.number{width:32px;color:#666;font-size:12px}.thumb{width:42px;height:42px;border-radius:8px;background:#171717;object-fit:cover;display:block}.song{font-weight:600;overflow-wrap:anywhere}.artist{color:#888;font-size:13px}.provider{color:#777;font-size:12px}.duration{color:#aaa;font-size:12px;font-variant-numeric:tabular-nums;text-align:right}.pagination{display:flex;gap:12px;align-items:center;justify-content:space-between;margin-top:24px}.linkbox{display:block;width:100%;padding:12px;border:1px solid #ffffff1a;border-radius:10px;background:#111;color:#999;font:12px system-ui;margin-top:20px}footer{margin-top:30px;color:#777;font-size:12px;display:flex;gap:16px;flex-wrap:wrap}footer a:hover{color:#fff}@media(max-width:620px){main{padding:24px 16px}header{flex-direction:column;align-items:start;gap:20px}.cover{width:180px}.provider{display:none}h1{font-family:Title,system-ui,sans-serif;font-size:28px}.actions{margin-top:18px}}'''


def track_count(count):
    word = 'трек' if count % 10 == 1 and count % 100 != 11 else 'трека' if count % 10 in (2,3,4) and count % 100 not in (12,13,14) else 'треков'
    return f'{count} {word}'


def page(shared, query):
    album = shared.get('kind') == 'album'
    kind = 'Альбом' if album else 'Любимые треки'
    identity = shared['id']
    title = esc(shared['title'])
    tracks = shared['tracks']
    try:
        current = max(1, min(max(1, math.ceil(len(tracks) / 100)), int(query.get('page', ['1'])[0])))
    except ValueError:
        current = 1
    start = (current - 1) * 100
    cover = shared.get('cover')
    placeholder = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13M9 9l12-2"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'
    image = f'<img class="cover" src="{esc(cover)}" alt="Обложка альбома">' if cover else '<div class="cover">' + placeholder + '</div>'
    author = shared.get('author') or {}
    profile = 'https://yoxi-hub.fun/u/' + str(author.get('id', ''))
    avatar = f'<img class="avatar" src="{esc(author["avatar"])}" alt="">' if author.get('avatar') else '<span class="avatar"></span>'
    author_link = f'<a class="author" href="{esc(profile)}" target="_blank" rel="noreferrer">{avatar}<span>Поделился <strong>{esc(author.get("name", "Listener"))}</strong> ↗</span></a>'
    rows = []
    providers = {'soundcloud': 'SoundCloud', 'yandex': 'Яндекс Музыка', 'spotify': 'Spotify'}
    for index, track in enumerate(tracks[start:start + 100], start + 1):
        thumb = f'<img class="thumb" src="{esc(track["cover"])}" alt="" loading="lazy">' if track.get('cover') else '<span class="thumb"></span>'
        name = esc(track['title'])
        if track.get('permalink'):
            name = f'<a href="{esc(track["permalink"])}" target="_blank" rel="noreferrer">{name}</a>'
        duration = int(track.get('durationMs', 0)) // 1000
        rows.append(f'<tr><td class="number">{index}</td><td style="width:58px">{thumb}</td><td><div class="song">{name}</div><div class="artist">{esc(track["artist"])}</div></td><td class="provider">{esc(providers.get(track["provider"],track["provider"]))}</td><td class="duration">{duration//60}:{duration%60:02}</td></tr>')
    namespace = 'album' if album else 'liked'
    url = f'https://yoxi-hub.fun/yoxium/{namespace}/{identity}'
    status = 'Синхронизация включена — импортированные альбомы получают изменения автора.' if album and shared.get('syncEnabled') else 'Публичная копия альбома.' if album else 'Библиотека выбранного сервиса.'
    pagination = ''
    if len(tracks) > 100:
        previous = f'<a class="button" href="?page={current-1}">← Назад</a>' if current > 1 else '<span></span>'
        following = f'<a class="button" href="?page={current+1}">Далее →</a>' if start + 100 < len(tracks) else '<span></span>'
        pagination = f'<nav class="pagination">{previous}<span class="muted">{start+1}–{min(start+100,len(tracks))} из {len(tracks)}</span>{following}</nav>'
    listing = '<table aria-label="Треки">' + ''.join(rows) + '</table>' if tracks else '<p class="muted">В альбоме пока нет треков.</p>'
    return f'''<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>{title} · Yoxium</title><style>{STYLE}</style></head><body><main><a class="brand" href="https://yoxi-hub.fun">YOXIUM</a><header>{image}<div class="info"><div class="kind">{kind} · {track_count(len(tracks))}</div><h1>{title}</h1>{author_link}<p class="status">{status}</p><div class="actions"><a class="button primary" href="yoxium://{namespace}/{identity}">Открыть в Yoxium</a><a class="button" href="https://yoxi-hub.fun/yoxium/linux">Linux</a><a class="button" href="https://yoxi-hub.fun/yoxium/windows">Windows</a></div><p class="muted">Для просмотра и импорта аккаунт YoxiHub и Premium не нужны.</p></div></header><section class="tracks">{listing}{pagination}</section><input class="linkbox" readonly aria-label="Ссылка на альбом" value="{url}"><footer><span>Если приложение не открылось: Плейлисты → Импортировать ссылку.</span><span>Воспроизведение использует ваш доступ к музыкальному сервису.</span></footer></main></body></html>'''
