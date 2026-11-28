#!/usr/bin/env bash
set -euo pipefail

# Release automation script for Yoxium
# Usage:
#   ./scripts/release.sh <version> "<changelog>"
# Example:
#   ./scripts/release.sh 0.2.8 "audio seek fix and neon visualizer"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

VERSION="${1:-}"
CHANGELOG="${2:-}"
REMOTE="${YOXIUM_GIT_REMOTE:-origin}"

if [[ -z "$VERSION" || -z "$CHANGELOG" ]]; then
  echo "Usage: $0 <version> \"<changelog>\""
  echo "Example: $0 0.2.8 \"fix audio seek recovery and new visualizer\""
  exit 1
fi

# Clean version string (remove leading 'v' if passed)
VERSION="${VERSION#v}"

echo "=========================================="
echo " Preparing release for Yoxium v${VERSION}"
echo " Changelog: ${CHANGELOG}"
echo "=========================================="

CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$CURRENT_BRANCH" == "download" ]]; then
  echo "Error: Cannot run release directly from 'download' branch. Switch to 'main'."
  exit 1
fi
if ! git remote get-url "$REMOTE" >/dev/null 2>&1; then
  echo "Error: Git remote '$REMOTE' is not configured. Set YOXIUM_GIT_REMOTE or add the repository remote."
  exit 1
fi

# 1. Update version in source files
echo "--> [1/5] Updating version numbers to ${VERSION}..."

# Settings.tsx (About section)
sed -i -E "s/Yoxium — v[0-9]+(\.[0-9]+)+/Yoxium — v${VERSION}/g" src/pages/Settings.tsx

# package.json
sed -i -E "s/\"version\": \"[0-9]+(\.[0-9]+)+\"/\"version\": \"${VERSION}\"/g" package.json

# src-tauri/Cargo.toml
sed -i -E "0,/version = \"[0-9]+(\.[0-9]+)+\"/s/version = \"[0-9]+(\.[0-9]+)+\"/version = \"${VERSION}\"/" src-tauri/Cargo.toml

# src-tauri/tauri.conf.json
sed -i -E "s/\"version\": \"[0-9]+(\.[0-9]+)+\"/\"version\": \"${VERSION}\"/g" src-tauri/tauri.conf.json

echo "Verified version changes:"
git diff -U0 package.json src-tauri/Cargo.toml src-tauri/tauri.conf.json src/pages/Settings.tsx || true

# 2. Frontend build (cached once for all targets)
echo "--> [2/5] Building frontend (bun run build)..."
bun run build

# Commit version bump to the working branch so working tree is clean for git checkout
echo "--> Committing version bump to ${CURRENT_BRANCH}..."
git add package.json src-tauri/Cargo.lock src-tauri/Cargo.toml src-tauri/tauri.conf.json src/pages/Settings.tsx
git commit -m "chore: release v${VERSION}" || true
git push "$REMOTE" "$CURRENT_BRANCH"

# Enable compiler caching via sccache if available
if command -v sccache >/dev/null 2>&1; then
  export RUSTC_WRAPPER="sccache"
  echo "--> Using sccache compiler cache"
fi

# 3. Linux Standalone Binary
echo "--> [3/5] Building Linux standalone binary (bun run tauri build --no-bundle)..."
sed -i -E 's/crate-type = \[.*\]/crate-type = ["staticlib", "rlib"]/' src-tauri/Cargo.toml
bun run tauri build --no-bundle -c '{"build":{"beforeBuildCommand":""}}'

# 4. MSVC statically links WebView2Loader; GNU requires a separate DLL (refs #48).
echo "--> [4/5] Building Windows executable via x86_64-pc-windows-msvc..."
sed -i -E 's/crate-type = \[.*\]/crate-type = ["staticlib", "rlib"]/' src-tauri/Cargo.toml
WINDOWS_CARGO="${YOXIUM_WINDOWS_CARGO:-cargo-xwin}"
if ! command -v "$WINDOWS_CARGO" >/dev/null 2>&1; then
  WINDOWS_CARGO="$REPO_ROOT/builds/tooling/bin/cargo-xwin"
fi
if [[ ! -x "$WINDOWS_CARGO" ]] && ! command -v "$WINDOWS_CARGO" >/dev/null 2>&1; then
  echo "Install cargo-xwin and LLVM before building Windows (see docs/windows-webview2.md)."
  exit 1
fi
export XWIN_CACHE_DIR="${XWIN_CACHE_DIR:-$REPO_ROOT/builds/xwin-cache}"
export XWIN_ARCH=x86_64
RUSTFLAGS="-C target-feature=+crt-static" "$WINDOWS_CARGO" build --release --target x86_64-pc-windows-msvc --manifest-path src-tauri/Cargo.toml
python3 scripts/check-windows-imports.py src-tauri/target/x86_64-pc-windows-msvc/release/yoxium.exe

# 5. Android ARM64 APK; helper restores cdylib flags before desktop branch changes.
echo "--> [5/5] Building Android ARM64 APK..."
YOXIUM_FRONTEND_READY=1 ./scripts/build-android.sh aarch64 release
# 6. Copying binaries to builds/
echo "--> Staging packaged artifacts into builds/..."
mkdir -p builds

LINUX_BIN="src-tauri/target/release/yoxium"
WINDOWS_BIN="src-tauri/target/x86_64-pc-windows-msvc/release/yoxium.exe"
ANDROID_APK_SRC="src-tauri/gen/android/app/build/outputs/apk/arm64/release/app-arm64-release.apk"

if [[ ! -f "$LINUX_BIN" ]]; then
  echo "Error: Linux binary not found at $LINUX_BIN"
  exit 1
fi
if [[ ! -f "$WINDOWS_BIN" ]]; then
  echo "Error: Windows binary not found at $WINDOWS_BIN"
  exit 1
fi
#if [[ -z "$ANDROID_APK_SRC" || ! -f "$ANDROID_APK_SRC" ]]; then
#  echo "Error: Android release APK not found in src-tauri/gen/android/app/build/outputs/apk"
#  exit 1
#fi

# Clean up deprecated / duplicate binaries from local builds/
rm -f builds/yoxium.exe builds/yoxium.AppImage builds/Yoxium_*_amd64.AppImage builds/yoxium

cp -f "$LINUX_BIN" builds/yoxium-linux
cp -f "$LINUX_BIN" "builds/Yoxium_${VERSION}_linux"
cp -f "$WINDOWS_BIN" builds/yoxium-windows.exe
cp -f "$WINDOWS_BIN" "builds/Yoxium_${VERSION}.exe"
cp -f "$ANDROID_APK_SRC" builds/yoxium.apk
cp -f "$ANDROID_APK_SRC" "builds/Yoxium_${VERSION}.apk"

chmod +x builds/yoxium-linux "builds/Yoxium_${VERSION}_linux"

echo "Artifacts prepared in builds/:"
ls -lh builds/yoxium-linux builds/yoxium-windows.exe

# Stage binaries into download branch
echo "--> Updating 'download' branch with release binaries..."
if ! git diff --quiet src-tauri/Cargo.lock; then
  git add src-tauri/Cargo.lock
  git commit -m "chore: update Cargo.lock to v${VERSION}" || true
  git push "$REMOTE" "$CURRENT_BRANCH"
fi

TEMP_DIR="$(mktemp -d)"
cp -f builds/yoxium-linux "$TEMP_DIR/yoxium-linux"
cp -f builds/yoxium-windows.exe "$TEMP_DIR/yoxium-windows.exe"
cp -f builds/yoxium.apk "$TEMP_DIR/yoxium.apk"

# Configure git large postBuffer
git config http.postBuffer 524288000

# Checkout the existing download branch, or create it from the source branch
# on the first release of a new repository.
if git ls-remote --exit-code --heads "$REMOTE" download >/dev/null 2>&1; then
  git fetch "$REMOTE" download
  git checkout -B download FETCH_HEAD
elif git show-ref --verify --quiet refs/heads/download; then
  git checkout download
else
  git checkout -b download "$CURRENT_BRANCH"
fi

# Remove deprecated / duplicate artifacts from download branch
git rm -f yoxium.AppImage yoxium.exe yoxium 2>/dev/null || true

cp -f "$TEMP_DIR/yoxium-linux" ./yoxium-linux
cp -f "$TEMP_DIR/yoxium-windows.exe" ./yoxium-windows.exe
cp -f "$TEMP_DIR/yoxium.apk" ./yoxium.apk
chmod +x ./yoxium-linux

rm -rf "$TEMP_DIR"

git add yoxium-linux
git add yoxium-windows.exe
git add yoxium.apk

COMMIT_MSG="v${VERSION}: ${CHANGELOG}"
echo "Committing: $COMMIT_MSG"
git commit -m "$COMMIT_MSG"

echo "Pushing to upstream download branch..."
git push -u "$REMOTE" download

# Switch back to original branch
echo "Switching back to $CURRENT_BRANCH..."
git checkout "$CURRENT_BRANCH"

echo "=========================================="
echo " Release v${VERSION} completed successfully!"
echo "=========================================="
