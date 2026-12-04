use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WeatherProfile {
    pub color: Option<String>,
    pub size: Option<f32>,
    pub width: Option<f32>,
    pub speed: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistRef {
    #[serde(default)]
    pub id: Option<String>,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    /// "soundcloud" | "yandex"
    pub provider: String,
    #[serde(deserialize_with = "deserialize_track_title")]
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub album: Option<String>,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub cover: Option<String>,
    /// Opaque provider-specific payload used to resolve the real stream URL.
    pub stream_ref: serde_json::Value,
    #[serde(default)]
    pub liked: bool,
    /// Public web link for sharing, when known.
    #[serde(default)]
    pub permalink: Option<String>,
    /// Primary artist id (Yandex), used for "don't recommend this artist".
    #[serde(default)]
    pub artist_id: Option<String>,
    /// List of artists if known (for multiple artists navigation)
    #[serde(default)]
    pub artists: Vec<ArtistRef>,
    /// Release date (ISO string or year)
    #[serde(default)]
    pub release_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistMeta {
    pub id: String,
    pub provider: String,
    pub title: String,
    pub track_count: u64,
    pub cover: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeWidget {
    pub id: String,
    pub kind: String,
    #[serde(default)] pub title: String,
    #[serde(default)] pub size: String,
    #[serde(default)] pub limit: usize,
    #[serde(default)] pub genre: String,
    #[serde(default)] pub playlist: Option<PlaylistMeta>,
    #[serde(default)] pub station_modes: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StationGroup {
    pub id: String,
    pub title: String,
    pub playlists: Vec<PlaylistMeta>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveStation {
    pub seed: String,
    pub title: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDetail {
    pub meta: PlaylistMeta,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YandexStatus {
    pub login: String,
    pub uid: u64,
    pub full_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YandexHome {
    pub status: YandexStatus,
    pub liked_count: u64,
    pub playlists: Vec<PlaylistMeta>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundCloudUser {
    pub id: String,
    pub username: String,
    pub permalink_url: Option<String>,
    pub avatar_url: Option<String>,
    /// True when connected via OAuth token (full access: private playlists + likes).
    #[serde(default)]
    pub authed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistAlbum {
    pub id: String,
    pub title: String,
    pub year: Option<u32>,
    #[serde(default)]
    pub release_date: Option<String>,
    pub cover: Option<String>,
    pub track_count: Option<u32>,
    pub genre: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistProfile {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub cover: Option<String>,
    pub description: Option<String>,
    #[serde(default)]
    pub genres: Vec<String>,
    pub tracks_count: Option<u64>,
    pub top_tracks: Vec<Track>,
    pub albums: Vec<ArtistAlbum>,
    #[serde(default)]
    pub all_tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeFeed {
    pub yandex: Option<YandexHome>,
    pub soundcloud_chart: Option<Vec<Track>>,
    pub soundcloud_playlists: Option<Vec<PlaylistMeta>>,
    #[serde(default)]
    pub soundcloud_stream: Option<Vec<Track>>,
    #[serde(default)]
    pub spotify_playlists: Option<Vec<PlaylistMeta>>,
    #[serde(default)]
    pub deezer_chart: Option<Vec<Track>>,
    #[serde(default)]
    pub deezer_playlists: Option<Vec<PlaylistMeta>>,
    #[serde(default)]
    pub vk_audio: Option<Vec<Track>>,
    #[serde(default)]
    pub vk_playlists: Option<Vec<PlaylistMeta>>,
    #[serde(default)]
    pub ytmusic_sections: Option<Vec<crate::providers::ytmusic::YtHomeSection>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    /// Offset in seconds. Always 0.0 for unsynced lyrics.
    pub time: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    pub synced: bool,
    pub lines: Vec<LyricLine>,
    pub provider: String,
}

/// Public appearance settings shared with the Roblox script.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RobloxConfig {
    pub use_accent_for_text: bool,
    pub island_position: String,
    pub island_x: f32,
    pub island_y: f32,
    pub lyrics_mode: String,
    pub lyrics_follow_player: bool,
    pub lyrics_face_camera: bool,
    pub hotkeys_enabled: bool,
    pub visibility_key: String,
    pub previous_key: String,
    pub toggle_key: String,
    pub next_key: String,
    pub glass_border_color: String,
    pub glass_border_transparency: f32,
    pub island_scale: f32,
    pub pill_width: f32,
    pub pill_height: f32,
    pub expanded_width: f32,
    pub expanded_height: f32,
    pub vinyl_spin_speed: f32,
    pub lyrics_distance: f32,
    pub side_offset: f32,
    pub height_offset: f32,
    pub letter_fade_time: f32,
    pub letter_bounce: f32,

    pub background_color: String,
    pub text_color: String,
    pub subtext_color: String,
    pub accent_color: String,
    pub lyrics_color: String,
    pub lyrics_accent_color: String,
    pub background_transparency: f32,
    pub lyrics_enabled: bool,
}

impl Default for RobloxConfig {
    fn default() -> Self {
        Self {
            use_accent_for_text: false,
            island_position: "top".into(),
            island_x: 0.5,
            island_y: 0.1,
            lyrics_mode: "world".into(),
            lyrics_follow_player: true,
            lyrics_face_camera: true,
            hotkeys_enabled: false,
            visibility_key: "F6".into(),
            previous_key: "F7".into(),
            toggle_key: "F8".into(),
            next_key: "F9".into(),
            glass_border_color: "#ffffff".into(),
            glass_border_transparency: 0.86,
            island_scale: 1.0,
            pill_width: 250.0,
            pill_height: 36.0,
            expanded_width: 370.0,
            expanded_height: 180.0,
            vinyl_spin_speed: 50.0,
            lyrics_distance: 8.0,
            side_offset: 4.2,
            height_offset: 0.4,
            letter_fade_time: 1.5,
            letter_bounce: 0.6,
            background_color: "#000000".into(),
            text_color: "#ffffff".into(),
            subtext_color: "#9696a5".into(),
            accent_color: "#e12d2d".into(),
            lyrics_color: "#e12d2d".into(),
            lyrics_accent_color: "#e12d2d".into(),
            background_transparency: 0.0,
            lyrics_enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxProfile {
    pub id: String,
    pub name: String,
    pub settings: RobloxConfig,
}

#[cfg(test)]
mod roblox_tests {
    #[test]
    fn glass_scene_blur_is_opt_in_and_saved() {
        let config: super::Config = serde_json::from_str("{}").unwrap();
        assert!(!config.glass_blur_scene);
        let config: super::Config = serde_json::from_str(r#"{"glassBlurScene":true}"#).unwrap();
        assert!(config.glass_blur_scene);
        assert_eq!(serde_json::to_value(config).unwrap()["glassBlurScene"], true);
    }
    #[test]
    fn empty_home_and_service_collapsing_round_trip() {
        let value = serde_json::json!({"homeWidgets":[],"pinnedServiceCollapsed":{"yandex":true,"soundcloud":false}});
        let config: super::Config = serde_json::from_value(value).unwrap();
        assert!(config.home_widgets.as_ref().unwrap().is_empty());
        assert_eq!(config.pinned_service_collapsed.get("yandex"), Some(&true));
        let restored: super::Config = serde_json::from_value(serde_json::to_value(config).unwrap()).unwrap();
        assert!(restored.home_widgets.unwrap().is_empty());
        assert_eq!(restored.pinned_service_collapsed.get("soundcloud"), Some(&false));
    }

    use super::*;

    #[test]
    fn older_configs_gain_roblox_defaults() {
        let config: Config = serde_json::from_str(r##"{"volume":0.5,"roblox":{"textColor":"#123456"}}"##).unwrap();
        assert_eq!(config.roblox.text_color, "#123456");
        assert_eq!(config.roblox.background_color, "#000000");
        assert_eq!(config.roblox.pill_width, 250.0);
        assert!(config.roblox.lyrics_enabled);
        let legacy: Config = serde_json::from_str("{}").unwrap();
        assert_eq!(legacy.roblox.accent_color, "#e12d2d");
        assert!(!legacy.roblox.use_accent_for_text);
        assert_eq!(legacy.roblox.island_position, "top");
        assert_eq!(legacy.roblox.lyrics_mode, "world");
        assert!(legacy.roblox.lyrics_follow_player);
        assert!(legacy.roblox.lyrics_face_camera);
        assert!(legacy.roblox_profiles.is_empty());
    }

    #[test]
    fn saved_roblox_settings_round_trip_without_exposing_credentials() {
        let mut config = Config::default();
        config.yandex_token = Some("private-account-token".into());
        config.roblox.text_color = "#12abef".into();
        config.roblox.lyrics_enabled = false;
        config.roblox.pill_width = 320.0;
        let saved = serde_json::to_string(&config).unwrap();
        let restored: Config = serde_json::from_str(&saved).unwrap();
        let public = serde_json::to_value(&restored.roblox).unwrap();
        assert_eq!(public["textColor"], "#12abef");
        assert_eq!(public["lyricsEnabled"], false);
        assert_eq!(public["pillWidth"], 320.0);
        assert!(!public.to_string().contains("private-account-token"));
        assert!(public.get("yandexToken").is_none());
    }

    #[test]
    fn appearance_profiles_and_dragged_position_survive_restart() {
        let mut config = Config::default();
        config.roblox.use_accent_for_text = true;
        config.roblox.island_position = "custom".into();
        config.roblox.island_x = 0.7;
        config.roblox.island_y = 0.8;
        config.roblox.lyrics_mode = "island".into();
        config.roblox.hotkeys_enabled = true;
        config.roblox.toggle_key = "K".into();
        config.roblox_profiles.push(RobloxProfile { id: "profile-1".into(), name: "My settings".into(), settings: config.roblox.clone() });
        let saved = serde_json::to_string(&config).unwrap();
        let restored: Config = serde_json::from_str(&saved).unwrap();
        assert_eq!(restored.roblox.island_x, 0.7);
        assert_eq!(restored.roblox.island_y, 0.8);
        assert_eq!(restored.roblox_profiles[0].settings.lyrics_mode, "island");
        assert!(restored.roblox_profiles[0].settings.use_accent_for_text);
        assert_eq!(restored.roblox_profiles[0].settings.toggle_key, "K");
    }

    #[test]
    fn download_dir_config_round_trip() {
        let legacy: Config = serde_json::from_str("{}").unwrap();
        assert_eq!(legacy.download_dir, None);

        let mut config = Config::default();
        config.download_dir = Some("/custom/music/path".into());
        let saved = serde_json::to_string(&config).unwrap();
        let restored: Config = serde_json::from_str(&saved).unwrap();
        assert_eq!(restored.download_dir, Some("/custom/music/path".into()));
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub minecraft: RobloxConfig,
    pub minecraft_profiles: Vec<RobloxProfile>,
    pub roblox: RobloxConfig,
    pub roblox_profiles: Vec<RobloxProfile>,
    pub yandex_token: Option<String>,
    pub volume: f32,
    pub muted: bool,
    pub language: String,
    /// Zen mode content: "cover" | "lyrics" | "queue"
    pub zen_layout: String,
    pub zen_background_mode: String,
    pub zen_custom_background: Option<String>,
    pub zen_lyrics_position: String,
    pub zen_progressive_lyrics: bool,
    #[serde(default = "default_zen_lyrics_font_size")]
    pub zen_lyrics_font_size: u8,
    #[serde(default = "default_liked_provider")]
    pub liked_default_provider: String,
    #[serde(default = "default_true")]
    pub liked_nav_collapsed: bool,
    #[serde(default = "default_true")]
    pub playlists_nav_collapsed: bool,
    pub player_bar_position: String,
    pub player_bar_x: Option<f32>,
    pub player_bar_y: Option<f32>,
    /// Discord Rich Presence on/off (application id is built in).
    pub discord_rpc_enabled: bool,
    /// Track list rendering: "list" | "grid".
    pub track_view: String,
    /// Where pinned items appear: "library" | "sidebar" | "both" | "none".
    pub pin_visibility: String,
    pub soundcloud_user: Option<String>,
    pub soundcloud_token: Option<String>,
    pub custom_background: Option<String>,
    pub background_opacity: f32,
    pub background_blur: f32,
    /// Smooth fade in/out around track start, pause and end.
    pub fade_enabled: bool,
    /// Background audio visualizer: enabled flag.
    pub visualizer_enabled: bool,
    /// Visualizer style: "bars" | "pulse" | "circle".
    pub visualizer_style: String,
    /// Visualizer anchor: "bottom" | "top" | "left" | "right".
    pub visualizer_position: String,
    /// Visualizer scale factor (0.3 - 2.0).
    pub visualizer_size: f32,
    /// Visualizer color: "accent" | "ocean" | "sunset" | "rainbow" | "custom:<hex>".
    pub visualizer_color: String,
    /// Visualizer neon glow effect enabled.
    pub visualizer_neon: bool,
    /// Group pinned tracks by service in the sidebar.
    pub pin_group_by_service: bool,
    /// Show popular tracks on SoundCloud on the home page.
    pub soundcloud_charts_enabled: bool,
    /// Show fresh releases from followed artists on SoundCloud on the home page.
    #[serde(default = "default_true")]
    pub soundcloud_stream_enabled: bool,
    /// Custom accent color (hex format, e.g. "#e12d2d").
    #[serde(default)]
    pub accent_color: Option<String>,
    /// My Wave widget pastel palette: "accent" | "sunset" | "ocean" | "violet" | "mono" | "custom".
    pub wave_color: String,
    /// Custom colors for My Wave gradient [color1, color2].
    #[serde(default)]
    pub wave_custom_colors: Option<[String; 2]>,
    /// Show the background visualizer inside Zen mode too.
    pub visualizer_in_zen: bool,
    /// Extra blur (px) applied to the background image and visualizer in Zen mode.
    pub zen_blur: f32,
    /// Mode to discover new songs in My Wave by skipping liked tracks
    pub wave_skip_liked: bool,
    /// Translate Discord Rich Presence status to Russian
    #[serde(default)]
    pub discord_rpc_translate: bool,
    /// Upload and display local track covers in Discord RPC
    #[serde(default = "default_true")]
    pub discord_rpc_local_covers: bool,
    /// Show repeat button in Mini Player
    #[serde(default)]
    pub mini_player_repeat: bool,
    /// Last seen commit ID from the download branch for auto-updates.
    pub last_download_commit: Option<String>,
    #[serde(default)]
    pub spotify_client_id: Option<String>,
    #[serde(default)]
    pub spotify_client_secret: Option<String>,
    #[serde(default)]
    pub spotify_token: Option<String>,
    #[serde(default)]
    pub spotify_client_token: Option<String>,
    #[serde(default)]
    pub spotify_user: Option<SpotifyUser>,
    #[serde(default)]
    pub deezer_arl: Option<String>,
    #[serde(default)]
    pub deezer_user: Option<crate::providers::deezer::DeezerUser>,
    #[serde(default)]
    pub vk_cookie: Option<String>,
    #[serde(default)]
    pub vk_user_id: Option<u64>,
    #[serde(default)]
    pub vk_user: Option<crate::providers::vk::VkUser>,
    #[serde(default)]
    pub ytmusic_cookie: Option<String>,
    #[serde(default)]
    pub yoxium_token: Option<String>,
    #[serde(default)]
    pub yoxium_user: Option<crate::yoxium_premium::YoxiumAccount>,
    #[serde(default = "default_true")]
    pub close_to_tray: bool,
    #[serde(default = "default_true")]
    pub wave_autoplay: bool,
    #[serde(default)]
    pub track_notifications: bool,
    #[serde(default)]
    pub equalizer_enabled: bool,
    #[serde(default)]
    pub equalizer_preset: Option<String>,
    #[serde(default)]
    pub equalizer_bands: Option<Vec<f32>>,
    #[serde(default)]
    pub equalizer_channel_mode: Option<String>,
    #[serde(default)]
    pub spatial_audio_enabled: Option<bool>,
    #[serde(default)]
    pub spatial_audio_width: Option<f32>,
    #[serde(default)]
    pub spatial_audio_bass: Option<f32>,
    /// Background style: "default" | "glass" | "dynamic"
    #[serde(default)]
    pub bg_style: Option<String>,
    /// Application surface palette preset.
    #[serde(default)]
    pub app_theme: Option<String>,
    /// Glass mode panel opacity (0.0 - 1.0)
    #[serde(default)]
    pub glass_opacity: Option<f32>,
    /// Glass mode panel blur (0 - 40 px)
    #[serde(default)]
    pub glass_blur: Option<f32>,
    /// Opt-in shared blur of the complete background scene, including effects.
    #[serde(default)]
    pub glass_blur_scene: bool,
    /// Dynamic cover blur (10 - 80 px)
    #[serde(default)]
    pub dynamic_blur: Option<f32>,
    /// Dynamic cover opacity (0.1 - 1.0)
    #[serde(default)]
    pub dynamic_opacity: Option<f32>,
    /// Weather effect: "none" | "rain"
    #[serde(default)]
    pub weather_effect: Option<String>,
    /// Weather rain intensity (0.5 - 2.0)
    #[serde(default)]
    pub weather_intensity: Option<f32>,
    #[serde(default)]
    pub weather_profiles: std::collections::HashMap<String, WeatherProfile>,
    #[serde(default)]
    pub pins_collapsible: bool,
    #[serde(default)]
    pub pins_collapsed: bool,
    #[serde(default)]
    pub pinned_tracks_collapsed: Option<bool>,
    #[serde(default)]
    pub pinned_playlists_collapsed: Option<bool>,
    #[serde(default)]
    pub home_sections: Option<Vec<String>>,
    #[serde(default)]
    pub home_widgets: Option<Vec<HomeWidget>>,
    #[serde(default)]
    pub pinned_service_collapsed: std::collections::HashMap<String, bool>,
    #[serde(default)]
    pub wave_modes: Option<Vec<String>>,
    /// Sidebar position: "left" | "right"
    #[serde(default)]
    pub sidebar_position: Option<String>,
    /// Sidebar collapsed state
    #[serde(default)]
    pub sidebar_collapsed: Option<bool>,
    /// Animation preset: "smooth" | "fast" | "spring" | "none" | "custom"
    #[serde(default)]
    pub animation_preset: Option<String>,
    /// Custom animation duration (ms)
    #[serde(default)]
    pub custom_animation_duration: Option<u32>,
    /// Custom animation easing curve: "smooth" | "snappy" | "spring" | "linear"
    #[serde(default)]
    pub custom_animation_easing: Option<String>,
    #[serde(default)]
    pub custom_font_family: Option<String>,
    #[serde(default)]
    pub custom_font_source: Option<String>,
    #[serde(default)]
    pub custom_font_url: Option<String>,
    #[serde(default)]
    pub font_size_scale: Option<f32>,
    /// Custom download directory for tracks and playlists. None = default platform directory.
    #[serde(default)]
    pub download_dir: Option<String>,
    /// Bypass system proxy / VPN for Yandex Music (direct Russian connection)
    #[serde(default)]
    pub yandex_direct: bool,
    /// Optional custom HTTP / SOCKS5 proxy URL for external services (Deezer, SoundCloud, Spotify, YouTube Music)
    #[serde(default)]
    pub proxy_url: Option<String>,
    /// Per-provider proxy URLs. Missing entries inherit the legacy proxy_url.
    #[serde(default)]
    pub service_proxies: std::collections::HashMap<String, String>,
}

fn default_true() -> bool {
    true
}

fn default_zen_lyrics_font_size() -> u8 { 24 }
fn default_liked_provider() -> String { "auto".into() }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyUser {
    pub id: String,
    pub display_name: String,
    pub avatar_url: Option<String>,
    pub product: Option<String>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            roblox: RobloxConfig::default(),
            roblox_profiles: Vec::new(),
            minecraft: RobloxConfig { letter_fade_time: 4.0, lyrics_accent_color: "#161616".into(), ..RobloxConfig::default() },
            minecraft_profiles: Vec::new(),
            yandex_token: None,
            volume: 0.8,
            muted: false,
            language: "en".into(),
            zen_layout: "cover".into(),
            zen_background_mode: "inherit".into(),
            zen_custom_background: None,
            zen_lyrics_position: "left".into(),
            zen_progressive_lyrics: false,
            zen_lyrics_font_size: 24,
            liked_default_provider: "auto".into(),
            liked_nav_collapsed: true,
            playlists_nav_collapsed: true,
            player_bar_position: "bottom".into(),
            player_bar_x: None,
            player_bar_y: None,
            discord_rpc_enabled: true,
            track_view: "list".into(),
            pin_visibility: "sidebar".into(),
            soundcloud_user: None,
            soundcloud_token: None,
            custom_background: None,
            background_opacity: 0.35,
            background_blur: 0.0,
            fade_enabled: true,
            visualizer_enabled: false,
            visualizer_style: "bars".into(),
            visualizer_position: "bottom".into(),
            visualizer_size: 1.0,
            visualizer_color: "accent".into(),
            visualizer_neon: true,
            pin_group_by_service: false,
            soundcloud_charts_enabled: true,
            soundcloud_stream_enabled: true,
            accent_color: None,
            wave_color: "accent".into(),
            wave_custom_colors: None,
            visualizer_in_zen: false,
            zen_blur: 0.0,
            wave_skip_liked: false,
            discord_rpc_translate: false,
            discord_rpc_local_covers: true,
            mini_player_repeat: true,
            last_download_commit: None,
            spotify_client_id: None,
            spotify_client_secret: None,
            spotify_token: None,
            spotify_client_token: None,
            spotify_user: None,
            deezer_arl: None,
            deezer_user: None,
            vk_cookie: None,
            vk_user_id: None,
            vk_user: None,
            ytmusic_cookie: None,
            yoxium_token: None,
            yoxium_user: None,
            close_to_tray: true,
            wave_autoplay: true,
            track_notifications: false,
            equalizer_enabled: false,
            equalizer_preset: Some("flat".into()),
            equalizer_bands: Some(vec![0.0, 0.0, 0.0, 0.0, 0.0]),
            equalizer_channel_mode: Some("both".into()),
            spatial_audio_enabled: Some(false),
            spatial_audio_width: Some(0.7),
            spatial_audio_bass: Some(0.6),
            bg_style: Some("default".into()),
            app_theme: Some("obsidian".into()),
            glass_opacity: Some(0.4),
            glass_blur: Some(20.0),
            glass_blur_scene: false,
            dynamic_blur: Some(40.0),
            dynamic_opacity: Some(0.55),
            weather_effect: Some("none".into()),
            weather_intensity: Some(1.0),
            weather_profiles: Default::default(),
            pins_collapsible: false,
            pins_collapsed: false,
            pinned_tracks_collapsed: None,
            pinned_playlists_collapsed: None,
            home_sections: None,
            home_widgets: None,
            pinned_service_collapsed: Default::default(),
            wave_modes: None,
            sidebar_position: Some("left".into()),
            sidebar_collapsed: Some(false),
            animation_preset: Some("smooth".into()),
            custom_animation_duration: Some(240),
            custom_animation_easing: Some("smooth".into()),
            custom_font_family: None,
            custom_font_source: Some("default".into()),
            custom_font_url: None,
            font_size_scale: Some(1.0),
            download_dir: None,
            yandex_direct: false,
            proxy_url: None,
            service_proxies: Default::default(),
        }
    }
}

/// Current Discord presence payload, pushed from the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcTrack {
    pub title: String,
    pub artist: String,
    pub cover: Option<String>,
    pub duration_sec: f64,
    pub position_sec: f64,
    pub playing: bool,
    #[serde(default)]
    pub is_wave: bool,
    #[serde(default)]
    pub context: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcState {
    pub track: Option<RpcTrack>,
    #[serde(default)]
    pub translate_ru: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YandexDeviceCode {
    pub user_code: String,
    pub verification_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemCheck {
    /// Linux only: WebKit plays media through GStreamer, so codec/source
    /// plugins are mandatory. Reports what is missing, if anything.
    pub media_ok: bool,
    pub missing: Vec<String>,
}

/// A user-created local album (collection of tracks).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Album {
    pub id: String,
    pub name: String,
    pub cover: Option<String>,
    pub tracks: Vec<Track>,
    #[serde(default)] pub local_version: u64,
    #[serde(default)] pub publication: Option<AlbumPublication>,
    #[serde(default)] pub subscription: Option<AlbumSubscription>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareAuthor { pub id: String, pub name: String, pub avatar: Option<String>, pub profile_url: String }
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumPublication { pub id: String, pub url: String, pub owner_id: String, pub revision: u64, pub sync_enabled: bool, pub dirty: bool }
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumSubscription { pub id: String, pub revision: u64, pub enabled: bool, pub sync_active: bool, pub author: ShareAuthor, #[serde(default)] pub missing: bool }
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedInfo { pub id: String, pub kind: String, pub author: Option<ShareAuthor>, pub revision: u64, pub sync_enabled: bool }
#[derive(Debug, Clone, Serialize)]
pub struct SharedPreview { #[serde(flatten)] pub detail: PlaylistDetail, pub shared: SharedInfo }


/// Yandex Music Rotor session batch of tracks ("Моя волна").
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RotorBatch {
    pub session_id: String,
    pub batch_id: String,
    pub tracks: Vec<Track>,
}

/// Aggregated listening time for one track.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TrackStat {
    pub title: String,
    pub artist: String,
    pub provider: String,
    pub cover: Option<String>,
    pub seconds: f64,
}

/// Listening activity: seconds per day, per track and per source context.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ListenStats {
    /// Local date ("2026-09-30") -> seconds listened that day.
    pub days: std::collections::HashMap<String, f64>,
    /// "provider:trackId" -> aggregated all-time listening.
    pub tracks: std::collections::HashMap<String, TrackStat>,
    /// Play source ("My Wave", playlist title, ...) -> seconds.
    pub contexts: std::collections::HashMap<String, f64>,
    /// Unix seconds of the last disk flush (write throttling).
    pub last_flush: u64,
}

fn deserialize_track_title<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    String::deserialize(deserializer).map(|title| crate::download::clean_title(&title))
}
