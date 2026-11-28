//! Renew a Web Player token through the existing persistent Spotify browser login.
//! This uses Spotify's own token flow, without asking the user to reconnect.
use crate::{commands::spotify_auth_script, config, media_server, AppState};
use std::sync::LazyLock;
use tauri::{
    webview::{Cookie, WebviewWindowBuilder},
    AppHandle, Manager, WebviewUrl,
};
static REFRESH: LazyLock<tokio::sync::Mutex<Option<(String, std::time::Instant)>>> =
    LazyLock::new(|| tokio::sync::Mutex::new(None));

pub async fn refresh(app: &AppHandle, state: &AppState) -> Result<(), String> {
    let expected = state
        .config
        .lock()
        .unwrap()
        .spotify_token
        .clone()
        .ok_or("Spotify not logged in")?;
    let mut attempt = REFRESH.lock().await;
    let current = state.config.lock().unwrap().spotify_token.clone();
    if current != Some(expected.clone()) {
        return current
            .map(|_| ())
            .ok_or_else(|| "Spotify not logged in".into());
    }
    #[cfg(not(target_os = "android"))]
    if app.get_webview_window("sp-auth").is_some() {
        return Err("spotify_login_in_progress".into());
    }
    if attempt
        .as_ref()
        .is_some_and(|(token, time)| token == &expected && time.elapsed().as_secs() < 30)
    {
        return Err("spotify_refresh_recently_attempted".into());
    }
    *attempt = Some((expected.clone(), std::time::Instant::now()));
    let nonce: String = rand::random::<[u8; 16]>()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    media_server::begin_spotify_refresh(nonce.clone());
    let script = spotify_auth_script(state.media_port, &format!("sp-refresh/{nonce}"));
    #[cfg(not(target_os = "android"))]
    let (sender, receiver) = tokio::sync::oneshot::channel();
    #[cfg(not(target_os = "android"))]
    let handle = app.clone();
    #[cfg(not(target_os = "android"))]
    let cookie = legacy_cookie(&expected);
    #[cfg(not(target_os = "android"))]
    let dispatch = app.run_on_main_thread(move || {
        let result = (|| {
            let window = WebviewWindowBuilder::new(
                &handle,
                "spotify-session-refresh",
                WebviewUrl::External("about:blank".parse().unwrap()),
            )
            .title("Yoxium — Spotify")
            .visible(false)
            .focused(false)
            .initialization_script(&script)
            .build()
            .map_err(|_| "spotify_refresh_unavailable".to_string())?;
            // Older frontends saved the raw cookie over the exchanged bearer token.
            // Restore that existing login before Spotify performs its own refresh.
            if let Some(value) = cookie {
                window
                    .set_cookie(
                        Cookie::build(("sp_dc", value))
                            .domain(".spotify.com")
                            .path("/")
                            .secure(true)
                            .http_only(true)
                            .max_age(
                                std::time::Duration::from_secs(30 * 86400)
                                    .try_into()
                                    .unwrap(),
                            )
                            .build(),
                    )
                    .map_err(|_| "spotify_refresh_unavailable".to_string())?;
            }
            window
                .navigate(
                    "https://open.spotify.com/collection/tracks"
                        .parse()
                        .unwrap(),
                )
                .map_err(|_| "spotify_refresh_unavailable".to_string())
        })();
        let _ = sender.send(result);
    });
    let result = async {
        #[cfg(target_os = "android")]
        crate::android_bridge::open_auth(
            "sp-refresh",
            "https://open.spotify.com/collection/tracks",
            &script,
        )?;
        #[cfg(not(target_os = "android"))]
        {
            dispatch.map_err(|_| "spotify_refresh_unavailable")?;
            tokio::time::timeout(std::time::Duration::from_secs(5), receiver)
                .await
                .map_err(|_| "spotify_refresh_unavailable")?
                .map_err(|_| "spotify_refresh_unavailable")??;
        }
        let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(25);
        while tokio::time::Instant::now() < deadline {
            if state.config.lock().unwrap().spotify_token.as_deref() != Some(&expected) {
                return Err("spotify_session_changed".into());
            }
            if let Some(payload) = media_server::take_spotify_refresh(&nonce) {
                let previous_client = state.spotify.web_client_token().await;
                state
                    .spotify
                    .set_web_client_token(payload.client_token.clone())
                    .await;
                let user = match state.spotify.validate_user_token(&payload.token).await {
                    Ok(user) => user,
                    Err(error) => {
                        state.spotify.set_web_client_token(previous_client).await;
                        return Err(error);
                    }
                };
                {
                    let mut cfg = state.config.lock().unwrap();
                    if cfg.spotify_token.as_deref() != Some(&expected) {
                        return Err("spotify_session_changed".into());
                    }
                    cfg.spotify_token = Some(payload.token.clone());
                    cfg.spotify_client_token = payload.client_token;
                    cfg.spotify_user = Some(user);
                    config::save(app, &cfg)?;
                }
                state.spotify.set_user_token(Some(payload.token)).await;
                return Ok(());
            }
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
        }
        Err("spotify_reconnect_required".into())
    }
    .await;
    media_server::finish_spotify_refresh(&nonce);
    #[cfg(target_os = "android")]
    crate::android_bridge::close_auth("sp-refresh");
    if let Some(window) = app.get_webview_window("spotify-session-refresh") {
        let _ = window.close();
    }
    result
}

fn legacy_cookie(token: &str) -> Option<String> {
    let clean = token.trim();
    let value = clean
        .strip_prefix("sp_dc=")
        .or_else(|| clean.starts_with("AQ").then_some(clean))?;
    let value = value.split(';').next()?.trim();
    (!value.is_empty()).then(|| value.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_legacy_cookies_are_restored_as_cookies() {
        assert_eq!(
            super::legacy_cookie("sp_dc=AQtest; other=value"),
            Some("AQtest".into())
        );
        assert_eq!(super::legacy_cookie("AQtest"), Some("AQtest".into()));
        assert_eq!(super::legacy_cookie("BQ-access-token"), None);
        assert_eq!(super::legacy_cookie("sp_dc=  "), None);
    }
}
