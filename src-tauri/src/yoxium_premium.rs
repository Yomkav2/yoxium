//! YOXIUM x YOXI HUB — проверка премиума по токену входа.
//!
//! Зависимости в Cargo.toml:
//! ```toml
//! reqwest = { version = "0.12", features = ["json", "blocking"] }
//! serde = { version = "1", features = ["derive"] }
//! serde_json = "1"
//! tokio = { version = "1", features = ["rt-multi-thread", "macros", "time"] }  # если нужен async-вариант
//! ```
//!
//! Самое короткое использование:
//! ```ignore
//! let haspremium = yoxi.has_premium().await;   // true / false
//! ```

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

/// Продовый адрес сайта. Для локальной отладки — http://127.0.0.1:3000
pub const YOXI_BASE_URL: &str = "https://www.yoxi-hub.fun";

/// Ссылка для кнопки «Войти через Discord».
/// local_port — порт локального сервера приложения, куда сайт вернёт токен.
pub fn login_url(local_port: u16) -> String {
    let redirect = format!("http://127.0.0.1:{local_port}/yoxi-login/");

    format!(
        "{YOXI_BASE_URL}/api/yoxium/discord/start?redirect_url={}",
        urlencode(&redirect)
    )
}

/// Минимальный процент-энкодер, чтобы не тащить лишнюю зависимость.
fn urlencode(value: &str) -> String {
    let mut out = String::with_capacity(value.len() * 3);

    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }

    out
}

/// Аккаунт YOXI HUB, под которым вошёл пользователь (для карточки в настройках).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YoxiumAccount {
    #[serde(default)]
    pub has_premium: bool,
    #[serde(default)]
    pub premium_source: Option<String>,
    #[serde(default)]
    pub discord_id: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub roles: Vec<String>,
}

/// Данные аккаунта по токену: кто вошёл и есть ли премиум.
pub async fn fetch_session(http: &reqwest::Client, token: &str) -> Result<YoxiumAccount, String> {
    let url = format!("{YOXI_BASE_URL}/api/yoxium/session");

    let response = http
        .get(url)
        .bearer_auth(token)
        .header(reqwest::header::USER_AGENT, concat!("Yoxium/", env!("CARGO_PKG_VERSION")))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.json::<serde_json::Value>().await.unwrap_or_default();
        return Err(session_error(status.as_u16(), &body).into());
    }

    response
        .json::<YoxiumAccount>()
        .await
        .map_err(|e| e.to_string())
}

fn session_error(status: u16, body: &serde_json::Value) -> &'static str {
    match (status, body["error"].as_str()) {
        (401, Some("invalid_token" | "missing_token")) |
        (403, Some("account_banned")) |
        (404, Some("account_not_found")) => "yoxium_session_expired",
        (429, _) => "yoxium_rate_limited",
        _ => "yoxium_session_unavailable",
    }
}

/// A delayed response from an old session must not log out a newer login.
pub fn invalidate_session(app: &tauri::AppHandle, state: &crate::AppState, token: &str) -> bool {
    use tauri::{Emitter, Manager};
    let mut cfg = state.config.lock().unwrap();
    if cfg.yoxium_token.as_deref() != Some(token) { return false; }
    cfg.yoxium_token = None;
    cfg.yoxium_user = None;
    if crate::config::save(app, &cfg).is_err() {
        eprintln!("Could not persist invalidated YoxiHub session");
    }
    if let Ok(directory) = app.path().app_data_dir() {
        let _ = std::fs::remove_file(directory.join("yoxium_session.json"));
    }
    drop(cfg);
    let _ = app.emit("yoxium-account-invalidated", ());
    true
}

#[cfg(test)]
mod session_tests {
    #[test]
    fn only_verified_auth_failures_invalidate_cached_accounts() {
        use serde_json::json;
        assert_eq!(super::session_error(401, &json!({"error":"invalid_token"})), "yoxium_session_expired");
        assert_eq!(super::session_error(403, &json!({"error":"account_banned"})), "yoxium_session_expired");
        for (status, body) in [(403, json!(null)), (503, json!({"error":"internal_error"})), (401, json!({"error":"gateway_error"}))] {
            assert_eq!(super::session_error(status, &body), "yoxium_session_unavailable");
        }
    }
}

/// Сколько держим ответ в кеше, чтобы не долбить сайт на каждый кадр.
pub const CACHE_TTL: Duration = Duration::from_secs(20);

// ---------------------------------------------------------------------------
// Модель ответа
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YoxiumStatus {
    #[serde(default)]
    pub ok: bool,
    /// Главный флаг. В JSON приходит как hasPremium (а также haspremium / premium).
    #[serde(default, alias = "haspremium", alias = "premium")]
    pub has_premium: bool,
    #[serde(default)]
    pub premium_source: Option<String>,
    #[serde(default)]
    pub premium_role: Option<String>,
    #[serde(default)]
    pub discord_id: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub avatar: Option<String>,
    #[serde(default)]
    pub roles: Vec<String>,
    /// Карта "функция -> доступна": ai_lyrics, ai_cover, player, ...
    #[serde(default)]
    pub features: HashMap<String, bool>,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub message: Option<String>,
}

impl YoxiumStatus {
    /// Доступна ли конкретная функция.
    pub fn allows(&self, feature: &str) -> bool {
        self.features.get(feature).copied().unwrap_or(false)
    }
}

#[derive(Debug, Clone)]
struct CacheEntry {
    status: YoxiumStatus,
    stored_at: Instant,
}

// ---------------------------------------------------------------------------
// Async-клиент
// ---------------------------------------------------------------------------

pub struct YoxiumAuth {
    base_url: String,
    token: String,
    http: reqwest::Client,
    cache: Mutex<Option<CacheEntry>>,
}

impl YoxiumAuth {
    /// Клиент с продовым адресом сайта.
    pub fn new(token: impl Into<String>) -> Self {
        Self::with_base_url(YOXI_BASE_URL, token)
    }

    pub fn with_base_url(base_url: impl Into<String>, token: impl Into<String>) -> Self {
        let base_url = base_url.into().trim_end_matches('/').to_string();

        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(8))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            base_url,
            token: token.into(),
            http,
            cache: Mutex::new(None),
        }
    }

    pub fn token(&self) -> &str {
        &self.token
    }

    fn cached(&self, allow_stale: bool) -> Option<YoxiumStatus> {
        let guard = self.cache.lock().ok()?;
        let entry = guard.as_ref()?;

        if allow_stale || entry.stored_at.elapsed() < CACHE_TTL {
            Some(entry.status.clone())
        } else {
            None
        }
    }

    fn store(&self, status: YoxiumStatus) {
        if let Ok(mut guard) = self.cache.lock() {
            *guard = Some(CacheEntry {
                status,
                stored_at: Instant::now(),
            });
        }
    }

    /// Полный статус. force = true — игнорировать кеш.
    /// При сетевой ошибке возвращает последнее известное значение, если оно было.
    pub async fn status(&self, force: bool) -> Option<YoxiumStatus> {
        if !force {
            if let Some(hit) = self.cached(false) {
                return Some(hit);
            }
        }

        let url = format!("{}/api/yoxium/premium", self.base_url);

        let sent = self
            .http
            .get(url)
            .query(&[("token", self.token.as_str())])
            .send()
            .await;

        match sent {
            Ok(response) => match response.json::<YoxiumStatus>().await {
                Ok(status) => {
                    self.store(status.clone());
                    Some(status)
                }
                Err(error) => {
                    eprintln!("[yoxium] не разобрал ответ сайта: {error}");
                    self.cached(true)
                }
            },
            Err(error) => {
                eprintln!("[yoxium] сайт недоступен: {error}");
                self.cached(true)
            }
        }
    }

    /// ТА САМАЯ СТРОКА: let haspremium = yoxi.has_premium().await;
    pub async fn has_premium(&self) -> bool {
        self.status(false)
            .await
            .map(|status| status.has_premium)
            .unwrap_or(false)
    }

    /// Доступ к конкретной функции (ai_lyrics, ai_cover, ...).
    pub async fn allows(&self, feature: &str) -> bool {
        if let Some(status) = self.status(false).await {
            if let Some(value) = status.features.get(feature) {
                return *value;
            }
        }

        // Функции нет в карте — спрашиваем точечно.
        self.check_feature(feature).await
    }

    /// Точечная проверка функции на сервере — быстрый гейт перед дорогим действием.
    pub async fn check_feature(&self, feature: &str) -> bool {
        #[derive(Deserialize)]
        struct FeatureAnswer {
            #[serde(default)]
            allowed: bool,
        }

        let url = format!("{}/api/yoxium/features", self.base_url);

        let sent = self
            .http
            .post(url)
            .json(&serde_json::json!({ "token": self.token, "feature": feature }))
            .send()
            .await;

        match sent {
            Ok(response) => match response.json::<FeatureAnswer>().await {
                Ok(answer) => answer.allowed,
                Err(_) => false,
            },
            Err(_) => false,
        }
    }

    /// Принудительно обновить статус.
    pub async fn refresh(&self) -> bool {
        self.status(true)
            .await
            .map(|status| status.has_premium)
            .unwrap_or(false)
    }

    /// Сообщить сайту, что пользователь вышел — токен сразу перестанет работать.
    pub async fn logout(&self) -> bool {
        let url = format!("{}/api/yoxium/logout", self.base_url);

        let ok = matches!(
            self.http
                .post(url)
                .json(&serde_json::json!({ "token": self.token }))
                .send()
                .await,
            Ok(response) if response.status().is_success()
        );

        if let Ok(mut guard) = self.cache.lock() {
            *guard = None;
        }

        ok
    }
}

/// Фоновый опрос статуса: UI читает AtomicBool без await.
pub fn spawn_premium_watcher(
    auth: Arc<YoxiumAuth>,
    flag: Arc<AtomicBool>,
    every: Duration,
) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        loop {
            let has_premium = auth.has_premium().await;
            flag.store(has_premium, Ordering::Relaxed);
            tokio::time::sleep(every).await;
        }
    })
}

// ---------------------------------------------------------------------------
// Блокирующий вариант (если приложение без tokio)
// ---------------------------------------------------------------------------

pub struct YoxiumAuthBlocking {
    base_url: String,
    token: String,
    http: reqwest::blocking::Client,
    cache: Mutex<Option<CacheEntry>>,
}

impl YoxiumAuthBlocking {
    pub fn new(token: impl Into<String>) -> Self {
        Self::with_base_url(YOXI_BASE_URL, token)
    }

    pub fn with_base_url(base_url: impl Into<String>, token: impl Into<String>) -> Self {
        Self {
            base_url: base_url.into().trim_end_matches('/').to_string(),
            token: token.into(),
            http: reqwest::blocking::Client::builder()
                .timeout(Duration::from_secs(8))
                .build()
                .unwrap_or_else(|_| reqwest::blocking::Client::new()),
            cache: Mutex::new(None),
        }
    }

    /// let haspremium = yoxi.has_premium();
    pub fn has_premium(&self) -> bool {
        self.status(false)
            .map(|status| status.has_premium)
            .unwrap_or(false)
    }

    pub fn status(&self, force: bool) -> Option<YoxiumStatus> {
        if !force {
            if let Ok(guard) = self.cache.lock() {
                if let Some(entry) = guard.as_ref() {
                    if entry.stored_at.elapsed() < CACHE_TTL {
                        return Some(entry.status.clone());
                    }
                }
            }
        }

        let url = format!("{}/api/yoxium/premium", self.base_url);

        let fetched = self
            .http
            .get(url)
            .query(&[("token", self.token.as_str())])
            .send()
            .and_then(|response| response.json::<YoxiumStatus>());

        match fetched {
            Ok(status) => {
                if let Ok(mut guard) = self.cache.lock() {
                    *guard = Some(CacheEntry {
                        status: status.clone(),
                        stored_at: Instant::now(),
                    });
                }

                Some(status)
            }
            Err(error) => {
                eprintln!("[yoxium] проверка не удалась: {error}");

                self.cache
                    .lock()
                    .ok()
                    .and_then(|guard| guard.as_ref().map(|entry| entry.status.clone()))
            }
        }
    }

    pub fn allows(&self, feature: &str) -> bool {
        self.status(false)
            .map(|status| status.allows(feature))
            .unwrap_or(false)
    }

    pub fn logout(&self) -> bool {
        let url = format!("{}/api/yoxium/logout", self.base_url);

        let ok = self
            .http
            .post(url)
            .json(&serde_json::json!({ "token": self.token }))
            .send()
            .map(|response| response.status().is_success())
            .unwrap_or(false);

        if let Ok(mut guard) = self.cache.lock() {
            *guard = None;
        }

        ok
    }
}

// ---------------------------------------------------------------------------
// Пример встраивания в UI
// ---------------------------------------------------------------------------
//
// let haspremium = yoxi.has_premium().await;   // true / false
//
// if haspremium {
//     ui.button("ИИ-генерация текста для песен");
// } else {
//     ui.label("ИИ-генерация текста для песен — нужен Premium");
// }

/// Гейт «показать или скрыть»: Some(...) — показываем, None — прячем.
pub fn feature_gate(has_premium: bool, feature: &str) -> Option<String> {
    if has_premium {
        Some(feature.to_string())
    } else {
        None
    }
}
