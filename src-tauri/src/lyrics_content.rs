/// Storage failures and subscription stubs must never become displayed lyrics.
pub fn is_lyrics_text(text: &str) -> bool {
    let text = text.trim_start_matches('\u{feff}').trim();
    if text.is_empty() || text.len() > 512 * 1024 { return false; }
    let lower = text.to_ascii_lowercase();
    !["<?xml", "<error", "<!doctype", "<html", "{\"error", "{\"code"].iter().any(|prefix| lower.starts_with(prefix))
        && !lower.contains("x-amz-")
        && !lower.contains("internalerror")
        && !text.contains("Подключите подписку")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn storage_errors_are_not_lyrics() {
        for text in ["<?xml version=\"1.0\"?><Error><Code>InternalError</Code></Error>", "InternalErrorWe encountered an internal error X-Amz-Signature=redacted", "<html>503</html>", "\u{feff} <Error>AccessDenied</Error>", "Подключите подписку", ""] {
            assert!(!is_lyrics_text(text));
        }
        assert!(is_lyrics_text("[00:12.50]Строка песни\n[00:15.20]Ещё строка"));
        assert!(is_lyrics_text("Plain lyrics\nAnother line"));
    }
}
