use crate::models::LyricLine;
use std::sync::LazyLock;

/// Parses LRC lyrics (and plain text as a fallback) into lines.
/// Supports standard [mm:ss.xx], [mm:ss,xx], [hh:mm:ss.xx], [offset: +/-ms],
/// and strips enhanced karaoke word tags (<00:00.00>).
/// Returns `(lines, synced)`.
pub fn parse_lrc(text: &str) -> (Vec<LyricLine>, bool) {
    static TS: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"\[(?:(\d{1,2}):)?(\d{1,3}):(\d{1,2}(?:[.:,]\d{1,3})?)\]").unwrap());
    static OFFSET: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"(?i)\[offset:\s*([+-]?\d+)\]").unwrap());
    static INLINE: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"<[^>]+>").unwrap());

    if !crate::lyrics_content::is_lyrics_text(text) { return (Vec::new(), false); }
    let mut offset_ms: f64 = 0.0;
    for line in text.lines() {
        if let Some(cap) = OFFSET.captures(line) {
            if let Ok(val) = cap[1].parse::<f64>() {
                offset_ms = val;
                break;
            }
        }
    }
    let offset_secs = offset_ms / 1000.0;

    let mut synced_lines: Vec<LyricLine> = Vec::new();
    let mut plain_lines: Vec<LyricLine> = Vec::new();
    let mut any_synced = false;

    for line in text.lines() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("[offset:")
            || lower.starts_with("[ar:")
            || lower.starts_with("[ti:")
            || lower.starts_with("[al:")
            || lower.starts_with("[by:")
            || lower.starts_with("[length:")
            || lower.starts_with("[re:")
            || lower.starts_with("[ve:")
        {
            continue;
        }

        let mut times: Vec<f64> = Vec::new();
        let mut last_end = 0;
        for cap in TS.captures_iter(line) {
            let m = cap.get(0).unwrap();
            let hours: f64 = cap.get(1).and_then(|h| h.as_str().parse().ok()).unwrap_or(0.0);
            let mins: f64 = cap[2].parse().unwrap_or(0.0);
            let secs: f64 = cap[3].replace(',', ".").replace(':', ".").parse().unwrap_or(0.0);
            let total = (hours * 3600.0 + mins * 60.0 + secs + offset_secs).max(0.0);
            times.push(total);
            last_end = m.end();
            any_synced = true;
        }

        let raw_text = line[last_end.min(line.len())..].trim();
        // Strip inline karaoke timestamps e.g. <00:12.34>
        let clean_text = INLINE.replace_all(raw_text, "").trim().to_string();

        if times.is_empty() {
            if !clean_text.is_empty() {
                plain_lines.push(LyricLine { time: 0.0, text: clean_text });
            }
        } else {
            for t in times {
                synced_lines.push(LyricLine { time: t, text: clean_text.clone() });
            }
        }
    }

    if any_synced {
        synced_lines.sort_by(|a, b| a.time.total_cmp(&b.time));
        (synced_lines, true)
    } else {
        (plain_lines, false)
    }
}
