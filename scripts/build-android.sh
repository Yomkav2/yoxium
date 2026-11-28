#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ANDROID_TARGET="${1:-aarch64}"
ANDROID_MODE="${2:-release}"
case "$ANDROID_TARGET" in aarch64) flavor=arm64;; armv7) flavor=arm;; x86_64) flavor=x86_64;; i686) flavor=x86;; *) echo 'Target: aarch64, armv7, x86_64 or i686' >&2; exit 2;; esac
case "$ANDROID_MODE" in release) mode_args=();; debug) mode_args=(--debug);; *) echo 'Mode: release or debug' >&2; exit 2;; esac
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export NDK_HOME="${NDK_HOME:-$ANDROID_HOME/ndk/26.3.11579264}"
if [[ -d /usr/lib/jvm/java-21-openjdk ]]; then export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk}"; fi
export PATH="$NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin:$PATH"
# Android requires a JNI shared library. Restore the desktop invariant even on failure.
restore_crate_type() {
  sed -i -E 's/crate-type = \[.*\]/crate-type = ["staticlib", "rlib"]/' src-tauri/Cargo.toml
  (cd src-tauri/gen/android && ./gradlew --stop > /dev/null 2>&1) || true
}
trap restore_crate_type EXIT
sed -i -E 's/crate-type = \[.*\]/crate-type = ["staticlib", "cdylib", "rlib"]/' src-tauri/Cargo.toml
if [[ "${YOXIUM_FRONTEND_READY:-0}" != 1 ]]; then bun run build; fi
# Support devices using 16 KiB native memory pages as well as older Android versions.
export RUSTFLAGS="${RUSTFLAGS:-} -C link-arg=-Wl,-z,max-page-size=16384"
bun run tauri android build --target "$ANDROID_TARGET" "${mode_args[@]}" --split-per-abi --apk -c '{"build":{"beforeBuildCommand":""}}'
apk="src-tauri/gen/android/app/build/outputs/apk/$flavor/$ANDROID_MODE/app-$flavor-$ANDROID_MODE.apk"
test -f "$apk"
mkdir -p builds
if [[ "$ANDROID_TARGET" == aarch64 && "$ANDROID_MODE" == release ]]; then destination=builds/yoxium.apk; else destination="builds/yoxium-$ANDROID_TARGET-$ANDROID_MODE.apk"; fi
cp "$apk" "$destination"
printf 'Android APK: %s\n' "$destination"
