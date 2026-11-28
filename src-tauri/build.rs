fn main() {
    // Rust's crt-static (used by cargo-xwin) already selects the complete static
    // CRT. Tauri's VC-only shim forces dynamic UCRT and disables libucrt, which
    // conflicts with that selection. Keep the shim only for ordinary builds.
    let rust_static_crt = std::env::var("CARGO_CFG_TARGET_FEATURE")
        .unwrap_or_default()
        .split(',')
        .any(|feature| feature == "crt-static");
    let attributes = tauri_build::Attributes::new().windows_attributes(
        tauri_build::WindowsAttributes::new().static_vc_runtime(!rust_static_crt),
    );
    tauri_build::try_build(attributes).expect("failed to build Tauri resources");
}
