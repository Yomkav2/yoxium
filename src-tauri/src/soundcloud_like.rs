use reqwest::{Client, Method, StatusCode};

/// Public OAuth tokens use /likes; imported web sessions retain the v2 route.
/// A rejected mutation must stay an error, never be reported as a server like.
pub async fn set_like(
    http: &Client,
    public_api: &str,
    web_api: &str,
    client_id: &str,
    token: &str,
    uid: u64,
    track_id: &str,
    like: bool,
) -> Result<(), String> {
    let id = track_id
        .strip_prefix("soundcloud:tracks:")
        .unwrap_or(track_id);
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return Err("invalid_track_id".into());
    }
    let modern = format!("{public_api}/likes/tracks/soundcloud:tracks:{id}");
    let legacy = format!("{web_api}/users/{uid}/track_likes/{id}?client_id={client_id}");
    let routes = if like {
        vec![
            (Method::POST, modern),
            (Method::PUT, legacy.clone()),
            (Method::POST, legacy),
        ]
    } else {
        vec![(Method::DELETE, modern), (Method::DELETE, legacy)]
    };
    let mut last = StatusCode::NOT_FOUND;
    for (method, url) in routes {
        let mut request = http
            .request(method, url)
            .header("Authorization", format!("OAuth {token}"))
            .header("User-Agent", "Mozilla/5.0")
            .header("Accept", "application/json");
        if like {
            request = request
                .header("Content-Type", "application/json")
                .body("{}");
        }
        let response = request
            .send()
            .await
            .map_err(|_| "soundcloud_network_error".to_string())?;
        last = response.status();
        if last.is_success() {
            return Ok(());
        }
        // A 403 is an explicit service-side refusal (often a Cloudflare
        // challenge). Retrying private web routes cannot safely solve it.
        if last == StatusCode::FORBIDDEN {
            return Err("soundcloud_like_blocked".into());
        }
        if ![
            StatusCode::UNAUTHORIZED,
            StatusCode::FORBIDDEN,
            StatusCode::NOT_FOUND,
            StatusCode::METHOD_NOT_ALLOWED,
        ]
        .contains(&last)
        {
            break;
        }
    }
    Err(if last == StatusCode::UNAUTHORIZED {
        "invalid_token".into()
    } else {
        format!("soundcloud like status {}", last.as_u16())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    #[tokio::test]
    async fn web_session_falls_back_to_put_without_rediscovering_client_id() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let mut paths = Vec::new();
            for status in ["401 Unauthorized", "204 No Content"] {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut buf = vec![0; 4096];
                let n = socket.read(&mut buf).await.unwrap();
                let request = String::from_utf8_lossy(&buf[..n]);
                paths.push(request.lines().next().unwrap().to_owned());
                socket
                    .write_all(
                        format!(
                            "HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                        )
                        .as_bytes(),
                    )
                    .await
                    .unwrap();
            }
            paths
        });
        set_like(
            &Client::new(),
            &base,
            &base,
            "test",
            "test",
            7,
            "soundcloud:tracks:42",
            true,
        )
        .await
        .unwrap();
        let paths = server.await.unwrap();
        assert!(paths[0].starts_with("POST /likes/tracks/soundcloud:tracks:42 "));
        assert!(paths[1].starts_with("PUT /users/7/track_likes/42?client_id=test "));
    }
}
