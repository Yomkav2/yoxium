// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "windows")]
mod webview_bootstrap;

fn main() {
    #[cfg(target_os = "windows")]
    {
        if !webview_bootstrap::ensure_runtime() { return; }

        // Disable Chromium out-of-process audio service so that WASAPI audio sessions
        // belong to yoxium.exe rather than a child msedgewebview2.exe process.
        // This enables OBS Studio "Application Audio Output Capture", Discord screen
        // share audio, and Windows Volume Mixer (refs #50).
        match std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
            Ok(existing) => {
                if !existing.contains("AudioServiceOutOfProcess") {
                    std::env::set_var(
                        "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                        format!("{existing} {}", yoxium_lib::WINDOWS_WEBVIEW2_ARGS),
                    );
                }
            }
            Err(_) => {
                std::env::set_var(
                    "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                    yoxium_lib::WINDOWS_WEBVIEW2_ARGS,
                );
            }
        }
    }
    // Older Linux releases enabled WebKitGTK's audio mixer in the process
    // environment. The updater inherited it even after that code was removed.
    #[cfg(target_os = "linux")]
    {
        std::env::remove_var("WEBKIT_GST_ENABLE_AUDIO_MIXER");
        // WebKit creates both "webaudio" and a muted "music" Pulse stream.
        // WirePlumber stores both under application.name=yoxium, so the muted
        // stream's 0% volume can get restored onto WebAudio next launch.
        std::env::set_var("PULSE_PROP_state.restore-props", "false");

        // WebKitGTK with NVIDIA egl-wayland crashes on Wayland compositors that advertise
        // wp_linux_drm_syncobj_manager_v1 (wlroots 0.18+, lilith, etc.) with
        // "Buffer attached but no acquire point set" (Protocol error 71) because
        // egl-wayland creates a syncobj surface on the wl_surface, while GTK3 commits
        // the surface without setting explicit sync acquire points.
        // Disabling explicit sync in NVIDIA driver avoids the protocol violation while
        // keeping hardware-accelerated DMABuf rendering enabled (avoiding high CPU usage).
        if std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none() {
            std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1");
        }
    }

    yoxium_lib::run()
}
