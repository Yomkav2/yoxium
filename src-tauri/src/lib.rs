mod commands;
mod spotify_session;
mod community;
mod community_albums;
mod download;
mod config;
mod lrc;
mod lyrics;
mod lyrics_content;
mod station_catalog;
mod soundcloud_like;
pub mod media_server;
pub mod api_server;
pub mod models;
pub mod providers;
pub mod rpc;
pub mod rpc_covers;
pub mod yoxium_premium;
pub mod android_bridge;

/// Browser arguments for WebView2 on Windows.
/// Disables out-of-process audio service so that Windows WASAPI audio sessions belong to
/// yoxium.exe rather than a child msedgewebview2.exe process. This enables OBS Studio
/// "Application Audio Output Capture", Discord screen share audio, and Windows Volume Mixer (refs #50).
#[cfg(target_os = "windows")]
pub const WINDOWS_WEBVIEW2_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,AudioServiceOutOfProcess --autoplay-policy=no-user-gesture-required";

use providers::soundcloud::SoundCloud;
use providers::yandex::Yandex;
use std::sync::{Arc, Mutex};
#[cfg(desktop)]
use tauri::menu::{Menu, MenuItem};
#[cfg(desktop)]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::Manager;

pub struct AppState {
    /// API calls: bounded timeouts.
    pub http: reqwest::Client,
    /// File downloads: no total timeout.
    pub download_http: reqwest::Client,
    pub config: Mutex<models::Config>,
    pub sc: SoundCloud,
    pub ya: Mutex<Option<Yandex>>,
    pub spotify: providers::spotify::SpotifyProvider,
    pub deezer: providers::deezer::DeezerProvider,
    pub ytmusic: providers::ytmusic::YouTubeMusicProvider,
    pub vk: providers::vk::VkProvider,
    /// Port of the loopback media server serving proxied CDN audio.
    pub media_port: u16,
    /// Discord Rich Presence thread handle.
    pub rpc: Mutex<Option<rpc::RpcHandle>>,
    /// Discord RPC cover art cache.
    pub cover_cache: Arc<rpc_covers::CoverCache>,
    /// Cancel flag of the running Yandex device-flow poll, if any.
    pub auth_cancel: Mutex<Option<Arc<std::sync::atomic::AtomicBool>>>,
    /// Listening activity, lazily flushed to disk.
    pub stats: Mutex<models::ListenStats>,
    pub recent: Mutex<Vec<models::Track>>,
    pub shared_playlists: Mutex<Vec<models::PlaylistDetail>>,
    pub playlist_orders: Mutex<std::collections::HashMap<String, Vec<String>>>,
    pub albums: Mutex<Vec<models::Album>>,
    pub album_sync_gate: tokio::sync::Mutex<()>,
    /// Flag indicating the app is explicitly terminating (prevents prevent_close hang).
    pub is_quitting: std::sync::atomic::AtomicBool,
}

/// Build a provider HTTP client with that provider's configured proxy.
pub fn provider_http(config: &models::Config, provider: &str) -> reqwest::Client {
    let proxy = config.service_proxies.get(provider)
        .filter(|value| !value.trim().is_empty())
        .or_else(|| config.proxy_url.as_ref().filter(|value| !value.trim().is_empty()));
    let mut builder = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(25));
    if let Some(proxy) = proxy {
        if let Ok(proxy) = reqwest::Proxy::all(proxy) {
            builder = builder.proxy(proxy);
        }
    }
    builder.build().expect("failed to build provider HTTP client")
}

pub fn yandex_http(config: &models::Config) -> reqwest::Client {
    if config.yandex_direct {
        reqwest::Client::builder()
            .no_proxy()
            .connect_timeout(std::time::Duration::from_secs(10))
            .timeout(std::time::Duration::from_secs(25))
            .build()
            .unwrap_or_else(|_| provider_http(config, "yandex"))
    } else {
        provider_http(config, "yandex")
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none() {
            std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1");
        }
    }

    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_deep_link::init());
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            #[cfg(desktop)] {
                use tauri::{Emitter, Manager};
                use tauri_plugin_deep_link::DeepLinkExt;
                #[cfg(any(target_os = "linux", target_os = "windows"))]
                if app.deep_link().register_all().is_err() { eprintln!("Could not register Yoxium URL scheme"); }
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    if let Some(id) = event.urls().iter().find_map(|url| community::share_id(url.as_str()).ok()) {
                        if let Some(win) = handle.get_webview_window("main") { let _ = win.show(); let _ = win.set_focus(); }
                        let _ = handle.emit("yoxium-shared-link", id);
                    }
                });
            }
            let cfg = config::load(app.handle());
            // Keep app/community traffic direct; each music service gets its own client.
            let http = provider_http(&models::Config::default(), "");
            let ya_http = yandex_http(&cfg);

            let download_http = reqwest::Client::builder()
                .connect_timeout(std::time::Duration::from_secs(10))
                .build()
                .expect("failed to build download client");

            let media_port = media_server::MediaServer::new().start().map_err(|e| {
                eprintln!("failed to start media server: {e}");
                e
            })?;

            api_server::start(app.handle().clone());

            let sc_cache = app
                .path()
                .app_config_dir()
                .ok()
                .map(|dir| dir.join("sc_client_id"));
            let sc_tracks_cache = app
                .path()
                .app_cache_dir()
                .ok()
                .map(|dir| dir.join("sc_tracks"));
            let sc = SoundCloud::with_tracks_cache(provider_http(&cfg, "soundcloud"), sc_cache, sc_tracks_cache);
            let ya = cfg
                .yandex_token
                .clone()
                .map(|token| Yandex::new(ya_http, token));

            let spotify = providers::spotify::SpotifyProvider::new(provider_http(&cfg, "spotify"));
            if cfg.spotify_token.is_some() {
                let sp = spotify.clone_ref();
                let tok = cfg.spotify_token.clone();
                let client = cfg.spotify_client_token.clone();
                tauri::async_runtime::spawn(async move {
                    sp.set_user_token(tok).await;
                    sp.set_web_client_token(client).await;
                });
            }
            if cfg.spotify_client_id.is_some() || cfg.spotify_client_secret.is_some() {
                let sp = spotify.clone_ref();
                let cid = cfg.spotify_client_id.clone();
                let csec = cfg.spotify_client_secret.clone();
                tauri::async_runtime::spawn(async move {
                    sp.set_credentials(cid, csec).await;
                });
            }

            let deezer = providers::deezer::DeezerProvider::new(provider_http(&cfg, "deezer"), cfg.deezer_arl.clone());
            let ytmusic = providers::ytmusic::YouTubeMusicProvider::new(provider_http(&cfg, "ytmusic"), cfg.ytmusic_cookie.clone());
            let vk = providers::vk::VkProvider::new(provider_http(&cfg, "vk"), cfg.vk_cookie.clone(), cfg.vk_user_id);

            let cover_cache = Arc::new(rpc_covers::CoverCache::new(app.path().app_data_dir().ok()));

            app.manage(AppState {
                http,
                download_http,
                config: Mutex::new(cfg.clone()),
                sc,
                ya: Mutex::new(ya),
                spotify,
                deezer,
                ytmusic,
                vk,
                media_port,
                rpc: Mutex::new(None),
                cover_cache,
                auth_cancel: Mutex::new(None),
                stats: Mutex::new(config::load_json::<models::ListenStats>(
                    app.handle(),
                    "listen_stats.json",
                )
                .unwrap_or_default()),
                recent: Mutex::new(config::load_json(app.handle(), "recent_tracks.json").unwrap_or_default()),
                shared_playlists: Mutex::new(config::load_json(app.handle(), "shared_playlists.json").unwrap_or_default()),
                playlist_orders: Mutex::new(config::load_json(app.handle(), "playlist_orders.json").unwrap_or_default()),
                albums: Mutex::new(config::load_json(app.handle(), "albums.json").unwrap_or_default()),
                album_sync_gate: tokio::sync::Mutex::new(()),
                is_quitting: std::sync::atomic::AtomicBool::new(false),
            });

            let sync_app = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut timer = tokio::time::interval(std::time::Duration::from_secs(60));
                loop { timer.tick().await; let _ = community_albums::sync_all(&sync_app, &sync_app.state::<AppState>()).await; }
            });

            // Discord RPC, if configured from a previous run.
            let state = app.state::<AppState>();
            commands::restart_rpc(&state);

            #[cfg(desktop)]
            {
                // System Tray
                let show_i = MenuItem::with_id(app, "show", "Show Yoxium", true, None::<&str>)?;
                let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
                let tray_menu = Menu::with_items(app, &[&show_i, &quit_i])?;

                if let Some(icon) = app.default_window_icon().cloned() {
                    let _tray = TrayIconBuilder::new()
                        .icon(icon)
                        .menu(&tray_menu)
                        .show_menu_on_left_click(false)
                        .tooltip("Yoxium")
                        .on_menu_event(|app, event| match event.id.as_ref() {
                            "show" => {
                                if let Some(win) = app.get_webview_window("main") {
                                    let _ = win.show();
                                    let _ = win.unminimize();
                                    let _ = win.set_focus();
                                }
                            }
                            "quit" => {
                                if let Some(state) = app.try_state::<AppState>() {
                                    state.is_quitting.store(true, std::sync::atomic::Ordering::SeqCst);
                                    let _ = commands::stats_flush(app.clone(), state);
                                }
                                // Destroy windows so event loop exits cleanly without hung cgroups
                                for (_, win) in app.webview_windows() {
                                    let _ = win.destroy();
                                }
                                app.exit(0);
                            }
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| {
                            if let TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } = event
                            {
                                let app = tray.app_handle();
                                if let Some(win) = app.get_webview_window("main") {
                                    if win.is_visible().unwrap_or(false) {
                                        let _ = win.hide();
                                    } else {
                                        let _ = win.show();
                                        let _ = win.unminimize();
                                        let _ = win.set_focus();
                                    }
                                }
                            }
                        })
                        .build(app)?;
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::artwork_dominant_color,
            community_albums::album_publish,
            community_albums::shared_album_import,
            community_albums::album_subscription_set,
            community_albums::album_sync_tick,
            community_albums::album_update,
            community_albums::album_cover_read,
            community::shared_publish,
            community::shared_fetch,
            community::shared_list,
            community::shared_import,
            community::shared_remove,
            community::shared_initial_link,
            community::community_sync,
            community::community_leaderboard,
            commands::get_config,
            commands::restart_app,
            commands::save_config,
            commands::search_tracks,
            commands::resolve_stream,
            commands::get_lyrics,
            commands::home_feed,
			            commands::provider_playlists,
            commands::get_liked,
            commands::get_playlist,
            commands::playlist_reorder_tracks,
            commands::yandex_status,
            commands::yandex_login,
            commands::yandex_logout,
            commands::yandex_device_start,
            commands::yandex_device_cancel,
            commands::yandex_set_like,
            commands::yandex_liked_ids,
            commands::rotor_start,
            commands::rotor_next_tracks,
            commands::rotor_send_feedback,
            commands::rotor_dislike_track,
            commands::rotor_dislike_artist,
            commands::yandex_set_dislike,
            commands::soundcloud_status,
            commands::soundcloud_connect,
            commands::soundcloud_connect_token,
            commands::soundcloud_oauth_start,
            commands::soundcloud_oauth_poll,
	            commands::soundcloud_liked_ids,
	            commands::soundcloud_liked_tracks,
	            commands::soundcloud_chart_genre,
                commands::yandex_stations,
	            commands::soundcloud_mixed_selections,
	            commands::soundcloud_set_like,
            commands::soundcloud_logout,
            commands::read_image_as_data_url,
	            commands::stats_record,
	            commands::stats_get,
                commands::recent_list,
                commands::recent_record,
	            commands::stats_flush,
	            commands::local_liked_list,
            commands::local_liked_add,
            commands::local_liked_remove,
	            commands::rpc_update,
	            commands::api_sync_playback,
            commands::game_sync_status,
            commands::album_reorder_tracks,
            commands::rpc_set_enabled,
            commands::albums_list,
            commands::album_create,
            commands::album_delete,
            commands::album_add_track,
            commands::album_remove_track,
		            commands::pinned_list,
		            commands::pinned_toggle,
		            commands::pinned_reorder,
		            commands::pinned_playlists_list,
		            commands::pinned_playlists_toggle,
		            commands::pinned_playlists_reorder,
			            commands::save_track,
		            commands::download_playlist_zip,
		            commands::get_default_download_dir,
		            commands::choose_download_dir,
		            commands::open_download_dir,
	            commands::system_check,
	            commands::open_mini_player,
	            commands::close_mini_player,
	            commands::set_mini_player_always_on_top,
	            commands::get_artist_profile,
				            commands::check_for_updates,
				            commands::apply_update,
				            commands::dismiss_update,
					            commands::spotify_test_status,
					            commands::spotify_status,
					            commands::spotify_login,
					            commands::spotify_logout,
					            commands::spotify_liked_tracks,
					            commands::spotify_liked_ids,
						            commands::spotify_user_playlists,
						            commands::spotify_set_like,
						            commands::spotify_oauth_start,
						            commands::spotify_oauth_poll,
				            commands::check_or_install_system,
			            commands::scan_local_audio_files,
			            commands::local_audio_durations,
                            commands::import_local_audio,
                            commands::local_library_load,
                            commands::local_library_save,
                            commands::copy_track_title,
			            commands::get_default_music_dir,
			            commands::yoxium_android_login,
                                commands::yoxium_login_url,
			            commands::yoxium_login_poll,
				            commands::yoxium_account_status,
					            commands::yoxium_logout,
					            commands::show_desktop_notification,
					            commands::android_audio_command,
                                commands::update_media_notification,
						            commands::clear_media_notification,
						            commands::deezer_login,
						            commands::deezer_logout,
						            commands::deezer_oauth_start,
						            commands::deezer_oauth_poll,
						            commands::deezer_status,
						            commands::deezer_liked_tracks,
						            commands::deezer_user_playlists,
						            commands::deezer_chart,
						            commands::vk_logout,
			            commands::vk_web_login_start,
			            commands::vk_web_login_poll,
						            commands::vk_status,
						            commands::vk_liked_tracks,
						            commands::vk_user_playlists,
						            commands::vk_set_like,
						            commands::ytmusic_set_cookie,
						            commands::ytmusic_logout,
						            commands::ytmusic_oauth_start,
						            commands::ytmusic_oauth_poll,
						            commands::ytmusic_status,
						            commands::ytmusic_home_sections,
						            commands::ytmusic_liked_tracks,
						            commands::ytmusic_user_playlists,
						        ])
				        .on_window_event(|_window, _event| {
				            #[cfg(desktop)]
				            if _window.label() == "mini-player" {
				                if let tauri::WindowEvent::Focused(true) = _event {
				                    let _ = _window.set_always_on_top(true);
				                }
				            } else if _window.label() == "main" {
				                if let tauri::WindowEvent::CloseRequested { api, .. } = _event {
				                    let app = _window.app_handle();
				                    let is_quitting = app
				                        .try_state::<AppState>()
				                        .map(|s| s.is_quitting.load(std::sync::atomic::Ordering::SeqCst))
				                        .unwrap_or(false);

				                    if is_quitting {
				                        return;
				                    }

				                    let close_to_tray = app
				                        .try_state::<AppState>()
				                        .map(|s| s.config.lock().unwrap().close_to_tray)
				                        .unwrap_or(true);

				                    if let Some(state) = app.try_state::<AppState>() {
				                        let _ = commands::stats_flush(app.clone(), state);
				                    }

				                    if close_to_tray {
				                        api.prevent_close();
				                        let _ = _window.hide();
				                    }
				                }
				            }
				        })
	        .run(tauri::generate_context!())
        .expect("error while running yoxium");
}
