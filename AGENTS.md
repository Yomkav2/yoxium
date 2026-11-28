# AGENTS.md

Instructions and workspace reference for AI coding agents working on **Yoxium**.

---

## 1. Project Overview & Structure

Yoxium is a modern, lightweight desktop music player for **SoundCloud** and **Yandex Music** built with **Tauri v2** (Rust backend) and **React 19** + **TypeScript** + **Tailwind CSS v4** + **Vite**.

### Key Directories
- `src/` — React frontend application.
  - `src/components/` — UI components (Player bar, Sidebar, ContextMenu, ZenMode, Cover, IconButton, HoverVolumeSlider, etc.).
  - `src/pages/` — Routes (Home, Liked, Playlist, Playlists, Albums, Artist, Search, Stats, Settings, MiniPlayer).
  - `src/lib/` — Frontend state & utilities (Zustand player store in `player.ts`, IPC wrappers, RPC client, config, broadcast sync).
  - `src/i18n/` — Internationalization strings (`en.json`, `ru.json`).
  - `src/assets/` — Fonts (`SyncopateRus.ttf`), icons, brand graphics.
- `src-tauri/` — Tauri v2 desktop backend (Rust).
  - `src-tauri/src/commands.rs` — Tauri IPC command implementations (audio stream resolution, auto-updater, pinned items, batch ZIP packaging).
  - `src-tauri/src/providers/` — API clients for `yandex.rs` and `soundcloud.rs`.
  - `src-tauri/src/rpc.rs` — Discord Rich Presence client (`type: 2` Listening activity).
  - `src-tauri/src/models.rs` — Shared data structs (Track, Playlist, ArtistProfile, Config).
  - `src-tauri/src/lib.rs` — Tauri application setup, window event listeners, command registry.
- `builds/` — Local store for packaged release binaries (`yoxium-linux`, `yoxium-windows.exe`, `yoxium.apk`).

---

## 2. Commands & Development Workflows

Package manager: **Bun** (Node-compatible).

### Verification & Typechecking
```bash
# Frontend build & TypeScript typecheck
bun run build

# Rust backend check (Linux)
cargo check --manifest-path src-tauri/Cargo.toml

# Rust backend cross-check (Windows GNU)
cargo check --target x86_64-pc-windows-gnu --manifest-path src-tauri/Cargo.toml
```

### Issue Tracking & Bug Fixing Workflow (`#<number>`)
- **Checking Issues:** When asked to fix a bug or when an issue is mentioned by number (e.g. `#33`, `пофикси #33`, `проверь #27`), **ALWAYS inspect the issue first** before touching code:
  ```bash
  ./scripts/issues.mjs <number>
  # or: bun run issues <number>
  ```
- **Inspect Attachments:** If the issue output lists screenshots/images (automatically downloaded to `/tmp/gitea-attachments/`), use the `Read` tool to visually inspect them.
- **Commit Reference:** When resolving an issue, reference it in commit messages and release notes using `refs #<number>` (e.g. `v0.6.6: fix SoundCloud HLS audio streaming; refs #33`).

### Production Release Packaging
```bash
# 1. Linux standalone binary (~8.5 MB, runs on double-click)
bun run tauri build --no-bundle -c '{"build":{"beforeBuildCommand":""}}'
# Output: src-tauri/target/release/yoxium -> builds/yoxium-linux

# 2. Windows standalone executable (~7.1 MB via MinGW cross-compilation)
RUSTFLAGS="-C link-args=-Wl,-Bstatic -lstdc++ -Wl,-Bdynamic" cargo build --release --target x86_64-pc-windows-gnu --manifest-path src-tauri/Cargo.toml
# Output: src-tauri/target/x86_64-pc-windows-gnu/release/yoxium.exe -> builds/yoxium-windows.exe

# 3. Android ARM64 APK (~11.6 MB)
bun run tauri android build --target aarch64 --apk -c '{"build":{"beforeBuildCommand":""}}'
# Output: src-tauri/gen/android/app/build/outputs/apk/... -> builds/yoxium.apk
```

---

## 3. Architecture & Layer Rules

### State & Window Communication
- **Zustand Player Store (`src/lib/player.ts`):** Single source of truth for audio playback, queue management, volume fades, and stats accumulation in the main window.
- **Mini Player Synchronization:** The Mini Player (`src/pages/MiniPlayer.tsx`) runs in a separate Tauri webview window. State sync between the main player and the Mini Player happens via `BroadcastChannel("yoxium-player")` and `src/lib/broadcast.ts`.

### API Providers
- **SoundCloud (`soundcloud.rs`):** Uses public client ID resolution and user OAuth tokens for private playlists/likes. Likes endpoint must paginate via `next_href` to load libraries beyond the initial 87-track page.
- **Yandex Music (`yandex.rs`):** Tracks-by-IDs endpoint (`/tracks?track-ids=...`) must be chunked in batches of 50 to avoid HTTP `414 URI Too Long` errors. Rotor recommendations power "My Wave".

### Discord RPC (`src-tauri/src/rpc.rs`)
- Discord Rich Presence activity type is `2` (`Listening`).
- `activity.details` displays track title (e.g. `🎵 {title}`).
- `activity.state` displays `{artist} • On {context}` or `{artist} • Paused`.
- On pause, omit the `timestamps` field from the replacement activity to stop countdown clocks. Discord rejects `timestamps: null` with code 4000.

---

## 4. UI & Styling Guidelines

*Complete guide:* See **`branding/STYLE.MD`** for detailed component rules, allowed gradients, and guidelines.

- **"Без слопа, всё в едином стиле":** Никогда не использовать разноцветные радужные/кислотные градиенты. Разрешён только фирменный глубокий красный градиент с верхним стеклянным бликом (`from-[#b81d1d] to-[#7f1111]` + `after:bg-gradient-to-b after:from-white/35`) и чистый AMOLED чёрный (`#000000`).
- **Согласование с пользователем (ОБЯЗАТЕЛЬНО):** Если в UI требуется добавить элемент, контрол или окно, аналога которого ещё нет в проекте — **запрещено придумывать отсебятиной, обязательно спросить пользователя** перед написанием кода.
- **Theme:** AMOLED pure black (`#000000`) background with subtle glassmorphic borders (`border-white/10`) and dark glossy accents.
- **Accent Color:** Neon red `#e12d2d` (`text-accent`, `bg-accent`, `border-accent`).
- **Headings Font:** `Syncopate RUS` (`font-syncopate`). **Requirement:** Texts styled with `Syncopate RUS` must be styled in **ALL CAPS** (`uppercase`), as the unicase glyph set breaks on lowercase Cyrillic characters.
- **Active Toggles & Player Controls:** Form switches use OpenCode square toggles. For player action buttons (Shuffle, Loop), strictly use a **flat design** (`text-accent` flat color with a subtle dot indicator) — **never** use glowing red boxes, border outlines (`border-accent`), or blur glow shadows (`shadow-[0_0_...]`).
- **Covers:** Avoid hardcoded pixel dimensions on `<Cover />` inside flexible grid views; use relative/fill sizing with `aspect-square`.

---

## 5. Critical Gotchas & Constraints

### 1. Tauri `custom-protocol` in Release Builds
In `src-tauri/Cargo.toml`, the `tauri` dependency **must** include `features = ["custom-protocol"]`. Without it, standalone binaries built via raw `cargo build` treat the environment as dev mode (`is_dev() = true`) and try to connect to `http://localhost:5173`, breaking on target machines.

### 2. Windows MinGW Linker Limits
In `src-tauri/Cargo.toml`, `crate-type` must remain `["staticlib", "rlib"]`. **Do not add `"cdylib"`**. Adding `cdylib` causes MinGW GNU linker failures (`error: export ordinal too large: 68404`) because Windows PE DLLs cannot export more than 65,535 symbols.

### 3. POSIX Executable Overwrite (`ETXTBSY: os error 26`)
Linux kernels block direct `std::fs::write` to active running binaries. In-app updater code (`apply_update` in `commands.rs`) must write new binaries to a temporary file (`.yoxium_update_{pid}.tmp`), `chmod 0o755`, remove destination via `std::fs::remove_file`, and atomically `rename` over the destination.

### 4. Git Remote Large File Buffer
When pushing packaged binaries or AppImages to remote repositories (`download` branch):
```bash
git config http.postBuffer 524288000
```
This avoids HTTP RPC post data rewind errors (`curl 65 seek callback returned error 1`).

### 5. Stats Date Math (DST Shift)
Never compute date keys using raw millisecond offsets `(week * 7 + day) * 86400000`. Always anchor date calculations to local noon (`12:00:00`) or construct calendar dates directly (`new Date(year, month, day)`) to avoid Daylight Saving Time shifts into previous days.
