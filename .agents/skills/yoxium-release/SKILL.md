---
name: yoxium-release
description: Build and release Yoxium application (Linux standalone binary, Windows EXE, and Android ARM64 APK). Updates version across About page and configs, builds all target binaries with compiler caching and single frontend build, commits to download branch as 'v<version>: <changelog>', and pushes to upstream download branch. Use whenever the user asks to build, package, bump version, release, or deploy Yoxium, or update the download branch.
---

# Yoxium Release & Packaging Skill

This skill automates the end-to-end build and release cycle for **Yoxium** (Tauri v2 + React + Rust).

## Workflow Overview

When triggered with a target version and changelog:
1. **Version Update**:
   - Updates version in `src/pages/Settings.tsx` (About section: `<p className="text-[13px] text-text-2">Yoxium — v<version></p>`)
   - Updates version in `package.json` (`"version": "<version>"`)
   - Updates version in `src-tauri/Cargo.toml` (`version = "<version>"`)
   - Updates version in `src-tauri/tauri.conf.json` (`"version": "<version>"`)
2. **Build Frontend & Compiler Caching**:
   - `bun run build` (builds frontend assets once into `dist/`)
   - Auto-detects `sccache` if present (`export RUSTC_WRAPPER=sccache`) to accelerate recompilation
3. **Build Linux Standalone Binary**:
   - Sets `crate-type = ["staticlib", "rlib"]`
   - `bun run tauri build --no-bundle -c '{"build":{"beforeBuildCommand":""}}'` -> standalone ELF at `src-tauri/target/release/yoxium`
4. **Build Windows Executable**:
   - Sets `crate-type = ["staticlib", "rlib"]` (without `cdylib` to prevent MinGW export ordinal overflow)
   - `RUSTFLAGS="-C link-args=-Wl,-Bstatic -lstdc++ -Wl,-Bdynamic" cargo build --release --target x86_64-pc-windows-gnu --manifest-path src-tauri/Cargo.toml` -> `src-tauri/target/x86_64-pc-windows-gnu/release/yoxium.exe`
5. **Build Android ARM64 APK**:
   - Sets `crate-type = ["staticlib", "cdylib", "rlib"]`
   - `export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"`
   - `export NDK_HOME="${NDK_HOME:-$HOME/Android/Sdk/ndk/26.3.11579264}"`
   - `export PATH="$NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin:$PATH"`
   - `bun run tauri android build --target aarch64 --apk -c '{"build":{"beforeBuildCommand":""}}'` -> APK at `src-tauri/gen/android/app/build/outputs/apk/.../*release*.apk`
   - Restores `crate-type = ["staticlib", "rlib"]`
6. **Stage Local Artifacts**:
   - Copies into `builds/` (no duplicate aliases or AppImage):
     - `yoxium-linux`, `Yoxium_<version>_linux`
     - `yoxium-windows.exe`, `Yoxium_<version>.exe`
     - `yoxium.apk`, `Yoxium_<version>.apk`
7. **Commit & Push to `download` Branch**:
   - Replaces binaries in root of `download` branch: `yoxium-linux`, `yoxium-windows.exe`, `yoxium.apk`
   - Cleans up deprecated `yoxium.AppImage` and `yoxium.exe`
   - Commits with message: `v<version>: <changelog>`
   - Pushes to remote: `git push upstream download`
   - Restores the original working branch (e.g. `main`)

---

## Execution Options

### Option A: Via Release Automation Script (Recommended)
Run the automated script located in the repository:
```bash
cd /home/tosha/Projects/Yoxium
./scripts/release.sh <version> "<changelog>"
```
Example:
```bash
./scripts/release.sh 0.3.992 "performance enhancements, optimized release pipeline"
```

### Option B: Step-by-Step Manual Execution
If custom flags or debugging is needed:

1. Update version strings:
   ```bash
   VERSION="0.3.992"
   sed -i -E "s/Yoxium — v[0-9]+\.[0-9]+\.[0-9]+/Yoxium — v${VERSION}/g" src/pages/Settings.tsx
   sed -i -E "s/\"version\": \"[0-9]+\.[0-9]+\.[0-9]+\"/\"version\": \"${VERSION}\"/g" package.json
   sed -i -E "0,/version = \"[0-9]+\.[0-9]+\.[0-9]+\"/s/version = \"[0-9]+\.[0-9]+\.[0-9]+\"/version = \"${VERSION}\"/" src-tauri/Cargo.toml
   sed -i -E "s/\"version\": \"[0-9]+\.[0-9]+\.[0-9]+\"/\"version\": \"${VERSION}\"/g" src-tauri/tauri.conf.json
   ```

2. Build frontend and set cache:
   ```bash
   bun run build
   if command -v sccache >/dev/null 2>&1; then export RUSTC_WRAPPER="sccache"; fi
   ```

3. Build artifacts:
   ```bash
   # Linux standalone
   sed -i -E 's/crate-type = \[.*\]/crate-type = ["staticlib", "rlib"]/' src-tauri/Cargo.toml
   bun run tauri build --no-bundle -c '{"build":{"beforeBuildCommand":""}}'

   # Windows standalone (.exe)
   RUSTFLAGS="-C link-args=-Wl,-Bstatic -lstdc++ -Wl,-Bdynamic" cargo build --release --target x86_64-pc-windows-gnu --manifest-path src-tauri/Cargo.toml

   # Android ARM64 APK
   sed -i -E 's/crate-type = \[.*\]/crate-type = ["staticlib", "cdylib", "rlib"]/' src-tauri/Cargo.toml
   export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
   export NDK_HOME="${NDK_HOME:-$HOME/Android/Sdk/ndk/26.3.11579264}"
   export PATH="$NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin:$PATH"
   bun run tauri android build --target aarch64 --apk -c '{"build":{"beforeBuildCommand":""}}'
   sed -i -E 's/crate-type = \[.*\]/crate-type = ["staticlib", "rlib"]/' src-tauri/Cargo.toml
   ```

4. Copy into `builds/`:
   ```bash
   mkdir -p builds
   rm -f builds/yoxium.exe builds/yoxium.AppImage builds/Yoxium_*_amd64.AppImage builds/yoxium
   cp -f src-tauri/target/release/yoxium builds/yoxium-linux
   cp -f src-tauri/target/release/yoxium "builds/Yoxium_${VERSION}_linux"
   cp -f src-tauri/target/x86_64-pc-windows-gnu/release/yoxium.exe builds/yoxium-windows.exe
   cp -f src-tauri/target/x86_64-pc-windows-gnu/release/yoxium.exe "builds/Yoxium_${VERSION}.exe"
   ANDROID_APK=$(find src-tauri/gen/android/app/build/outputs/apk -name "*release*.apk" -type f | head -n 1)
   cp -f "$ANDROID_APK" builds/yoxium.apk
   cp -f "$ANDROID_APK" "builds/Yoxium_${VERSION}.apk"
   ```

5. Push to `download` branch:
   ```bash
   git config http.postBuffer 524288000
   git checkout download
   git pull upstream download --rebase || true
   git rm -f yoxium.AppImage yoxium.exe yoxium 2>/dev/null || true
   cp -f builds/yoxium-linux ./yoxium-linux
   cp -f builds/yoxium-windows.exe ./yoxium-windows.exe
   cp -f builds/yoxium.apk ./yoxium.apk
   chmod +x ./yoxium-linux
   git add yoxium-linux yoxium-windows.exe yoxium.apk
   git commit -m "v${VERSION}: ${CHANGELOG}"
   git push upstream download
   git checkout main
   ```

---

## Important Constraints

- **Do NOT add `"cdylib"`** to `crate-type` in `src-tauri/Cargo.toml` for Windows builds. MinGW PE export limit will fail.
- **Ensure `tauri` dependency has `features = ["custom-protocol"]`**.
- **Buffer size**: Git pushes of binary files require `git config http.postBuffer 524288000`.
- **Unique filenames**: Ships `yoxium-linux`, `yoxium-windows.exe`, and `yoxium.apk` without duplicate aliases or AppImage.
