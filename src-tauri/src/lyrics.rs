use crate::lrc::parse_lrc;
use crate::models::{LyricLine, Lyrics, Track};
use crate::providers::yandex::Yandex;

fn clean_title(title: &str) -> String {
    static RE: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| regex::Regex::new(r"(?i)\s*[\(\[][^\)\]]*(?:feat|ft|prod|remix|official|video|audio|edit|version|deluxe|remaster)[^\)\]]*[\)\]]").unwrap());
    let cleaned = RE.replace_all(title, "");
    cleaned.trim().to_string()
}

fn primary_artist(track: &Track) -> String {
    if let Some(first) = track.artists.first() {
        if !first.name.trim().is_empty() {
            return first.name.trim().to_string();
        }
    }
    track
        .artist
        .split(&[',', ';', '&', '/'][..])
        .next()
        .unwrap_or(&track.artist)
        .trim()
        .to_string()
}

/// Resolves lyrics for a track: always prioritizing synchronized LRC lyrics
/// over plain text from all available sources (Yandex and LRCLIB).
pub async fn fetch_lyrics(
    http: &reqwest::Client,
    track: &Track,
    yandex: Option<&Yandex>,
) -> Option<Lyrics> {
    let mut plain_fallback: Option<Lyrics> = None;

    // 1. If track is from Yandex, try synced LRC first
    if track.provider == "yandex" {
        if let Some(ya) = yandex {
            if let Ok(Some(lrc)) = ya.lyrics(&track.id).await {
                let (lines, synced) = parse_lrc(&lrc);
                if synced && !lines.is_empty() {
                    return Some(Lyrics { synced: true, lines, provider: "yandex".into() });
                } else if !lines.is_empty() && plain_fallback.is_none() {
                    plain_fallback = Some(Lyrics { synced: false, lines, provider: "yandex".into() });
                }
            }
        }
    }

    // 2. Try LRCLIB (has synced lyrics for many international and popular tracks)
    let (lrclib_synced, lrclib_plain) = lrclib_lyrics(http, track).await;
    if let Some(lyrics) = lrclib_synced {
        return Some(lyrics);
    }
    if plain_fallback.is_none() {
        plain_fallback = lrclib_plain;
    }

    // 3. Fallback for SoundCloud/Spotify or Russian tracks: Yandex search / supplement
    if let Some(ya) = yandex {
        let yandex_track_id = if track.provider == "yandex" {
            Some(track.id.clone())
        } else {
            // For SoundCloud/Spotify tracks, search on Yandex to find matching track
            let query = format!("{} {}", primary_artist(track), clean_title(&track.title));
            ya.search(&query, 1, 0)
                .await
                .ok()
                .and_then(|list| list.into_iter().next().map(|t| t.id))
        };

        if let Some(id) = yandex_track_id {
            // Check synced lyrics on Yandex first
            if track.provider != "yandex" {
                if let Ok(Some(lrc)) = ya.lyrics(&id).await {
                    let (lines, synced) = parse_lrc(&lrc);
                    if synced && !lines.is_empty() {
                        return Some(Lyrics { synced: true, lines, provider: "yandex".into() });
                    }
                }
            }

            // Check plain lyrics from Yandex supplement if we have no fallback yet
            if plain_fallback.is_none() {
                if let Ok(Some(text)) = ya.supplement_lyrics(&id).await {
                    if !crate::lyrics_content::is_lyrics_text(&text) { return plain_fallback; }
                    let lines: Vec<LyricLine> = text
                        .lines()
                        .map(|l| LyricLine { time: 0.0, text: l.trim().to_string() })
                        .filter(|l| !l.text.is_empty())
                        .collect();
                    if !lines.is_empty() {
                        plain_fallback = Some(Lyrics { synced: false, lines, provider: "yandex".into() });
                    }
                }
            }
        }
    }

    plain_fallback
}

async fn lrclib_lyrics(http: &reqwest::Client, track: &Track) -> (Option<Lyrics>, Option<Lyrics>) {
    let duration = (track.duration_ms / 1000).to_string();
    let mut plain_candidate: Option<Lyrics> = None;

    // Exact lookup first.
    let exact_url = reqwest::Url::parse_with_params(
        "https://lrclib.net/api/get",
        &[
            ("artist_name", track.artist.as_str()),
            ("track_name", track.title.as_str()),
            ("duration", duration.as_str()),
        ],
    );
    if let Ok(url) = exact_url {
        if let Some(body) = lrclib_get(http, url.as_str()).await {
            let (synced, plain) = extract_lrclib_lyrics(&body);
            if synced.is_some() {
                return (synced, None);
            }
            if plain.is_some() && plain_candidate.is_none() {
                plain_candidate = plain;
            }
        }
    }

    // Fuzzy search with exact names
    if let Some((synced, plain)) = lrclib_search(http, &track.title, &track.artist).await {
        if synced.is_some() {
            return (synced, None);
        }
        if plain.is_some() && plain_candidate.is_none() {
            plain_candidate = plain;
        }
    }

    // Fuzzy search with cleaned title and primary artist
    let clean_t = clean_title(&track.title);
    let prim_a = primary_artist(track);
    if clean_t != track.title || prim_a != track.artist {
        if let Some((synced, plain)) = lrclib_search(http, &clean_t, &prim_a).await {
            if synced.is_some() {
                return (synced, None);
            }
            if plain.is_some() && plain_candidate.is_none() {
                plain_candidate = plain;
            }
        }
    }

    (None, plain_candidate)
}

async fn lrclib_search(
    http: &reqwest::Client,
    title: &str,
    artist: &str,
) -> Option<(Option<Lyrics>, Option<Lyrics>)> {
    let search = reqwest::Url::parse_with_params(
        "https://lrclib.net/api/search",
        &[
            ("track_name", title),
            ("artist_name", artist),
        ],
    )
    .ok()?
    .to_string();

    let list: serde_json::Value = http
        .get(&search)
        .header(reqwest::header::USER_AGENT, crate::providers::soundcloud::UA)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()?;

    let arr = list.as_array()?;
    let mut plain_first: Option<Lyrics> = None;

    // Pass 1: find any item that has synced lyrics
    for item in arr {
        let (synced, plain) = extract_lrclib_lyrics(item);
        if synced.is_some() {
            return Some((synced, None));
        }
        if plain.is_some() && plain_first.is_none() {
            plain_first = plain;
        }
    }

    Some((None, plain_first))
}

async fn lrclib_get(http: &reqwest::Client, url: &str) -> Option<serde_json::Value> {
    let resp = http
        .get(url)
        .header(reqwest::header::USER_AGENT, crate::providers::soundcloud::UA)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json().await.ok()
}

fn extract_lrclib_lyrics(v: &serde_json::Value) -> (Option<Lyrics>, Option<Lyrics>) {
    let synced_text = v["syncedLyrics"].as_str().filter(|s| crate::lyrics_content::is_lyrics_text(s));
    let plain_text = v["plainLyrics"].as_str().filter(|s| crate::lyrics_content::is_lyrics_text(s));

    let mut synced_res = None;
    let mut plain_res = None;

    if let Some(lrc) = synced_text {
        let (lines, synced) = parse_lrc(lrc);
        if synced && !lines.is_empty() {
            synced_res = Some(Lyrics { synced: true, lines, provider: "lrclib".into() });
        } else if !lines.is_empty() {
            plain_res = Some(Lyrics { synced: false, lines, provider: "lrclib".into() });
        }
    }

    if synced_res.is_none() && plain_res.is_none() {
        if let Some(plain) = plain_text {
            let lines: Vec<LyricLine> = plain
                .lines()
                .map(|l| LyricLine { time: 0.0, text: l.trim().to_string() })
                .filter(|l| !l.text.is_empty())
                .collect();
            if !lines.is_empty() {
                plain_res = Some(Lyrics { synced: false, lines, provider: "lrclib".into() });
            }
        }
    }

    (synced_res, plain_res)
}
