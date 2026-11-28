# Yoxium

Cross-platform desktop music player for **SoundCloud** and **Yandex Music**,
built with **Tauri 2 + Rust** (backend) and **React 19 + TypeScript + Tailwind CSS 4**
(frontend). AMOLED-pure-black UI with customizable accents, full glassmorphic background support, and a distraction-free Zen mode with synced lyrics.

## Download

- [**Windows**](https://yoxi-hub.fun/yoxium/windows)
- [**Linux**](https://yoxi-hub.fun/yoxium/linux)
- [**Android**](https://yoxi-hub.fun/yoxium/android)
- **IOS** *soon*
- **MacOS** *soon*

---

- [**Minecraft Mod Source**](http://83.143.112.6:3000/TinyTosha/YoxiumMC)

## Features

- **SoundCloud** — search, charts, full-track streaming, OAuth login with private playlists & liked tracks support.
- **Yandex Music** — login via device code or OAuth token: search, liked tracks, personal playlists, My Wave (endless flow with dislike & tuning), full-quality streams, synced lyrics.
- **Lyrics** — synced (karaoke-style) lyrics with autoscroll; Yandex Music first, [LRCLIB](https://lrclib.net) as a provider-independent fallback.
- **Listening Stats** — GitHub-style 52-week activity heatmap, total listening time, and top tracks / sources breakdown.
- **Audio Fades & Visualizer** — smooth fade transitions, responsive WebAudio frequency visualizer with customizable presets and Zen mode integration.
- **Zen mode** — click the track info in the player bar: the whole UI fades out and only the track and lyrics remain.
- **Discord Rich Presence** — displays current listening activity ("Listening to {Track}").
- **Custom frameless window** with glassmorphic transparency and customizable wallpaper background.

## Development

```bash
bun install
bun tauri dev
```

First Rust build takes a few minutes. Requires Tauri 2 system dependencies (on Arch: `webkit2gtk-4.1`, `gtk3`, `libayatana-appindicator`).

See [development and release guide](docs/development.md) for checks, Android builds, and the current publishing setup.

## Production build

```bash
bun run tauri build
```
