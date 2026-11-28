# Yoxium 0.6.9

- refs #36: persist selected audio files in app data instead of sending temporary browser blob URLs to the filesystem server. Keep original tags and stable file identity. Older imports using expired blob URLs need to be selected again; the library shows a migration hint.
- refs #37: separate Zen background, lyrics on any side, progressive reveal of synchronized lines and a closing transition. Respect reduced motion and disabled animations.
- refs #38: copy the track title from the shared context menu, including player, queue and Wave; use the native clipboard in desktop builds.
- refs #39: preserve the horizontal pins list while its track context menu is open.
- refs #40: edit local title, artist and cover using the existing image picker. Persist edits and apply them to library/queue/pinned/saved collection copies without changing the audio path.
- refs #41: anchor the liked collection artwork to the top of its header when service-specific share controls appear.
- refs #42: player on top, bottom, left or right, plus a draggable floating island with saved, bounded coordinates. Keep timer menus and cover previews inside the viewport.
- refs #43: Minecraft mod 1.1.5 isolates inherited shader discard/clip state and retries transient loading failures. Published separately to YoxiumMC main and download; source `7976e6ee14e46e28a93e4d49f862adafcaea2499`, artifact `fcfcff278ea74edc5a9849fa8675b7a7d1676728`.

Validation: frontend build/typecheck, 39 frontend tests, 41 Rust tests passed (one existing live Discord test intentionally ignored). Minecraft sync, packaging, OpenGL pixel/state regression and Vulkan checks passed. Browser checks covered local MP3 playback, metadata editing, Zen opening, sidebar/floating layout, drag bounds and the floating timer menu. The exact third-party Minecraft modpack from #43 was not supplied, so that combination still needs user retesting.

Linux and Windows are updated. Android remains disabled by the existing release script; its previous APK is retained.
