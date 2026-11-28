# Android development

Android Studio is optional. This workspace uses the Android SDK command-line
utilities, NDK 26.3 and JDK 21. Supported Android versions start at Android 7.0
(API 24). The phone build targets ARM64.

On Windows, open a new PowerShell terminal after installing the toolchain and
run:

```powershell
.\scripts\build-android-windows.ps1
```

The script uses the `bun.lock` versions, checks the frontend, builds the signed
release APK, and copies it to `builds/yoxium.apk`. The local build uses the
project's configured debug signing identity and is for device testing. Connect
an ARM64 phone with USB debugging enabled, then install it with:

```powershell
adb install -r builds/yoxium.apk
```

Keep the previous installation in place to preserve data. If Android reports a
signature conflict, do not uninstall the app; use an APK signed with the
existing release key.

```sh
# Builds the frontend and produces builds/yoxium.apk.
nice -n 15 ./scripts/build-android.sh aarch64 release

# Optional debug APK for an emulator; this command only builds it.
# It does not start any emulator.
nice -n 15 ./scripts/build-android.sh x86_64 debug
```

The helper limits Cargo to two jobs, uses Gradle's restricted worker count,
links native code for 16 KiB page compatibility, splits APKs by ABI, and restores
the desktop Cargo crate types on exit. Gradle runs without a persistent daemon.
The normal release script includes Android again, using the same helper.

Playback uses Media3 ExoPlayer inside `PlaybackService`, with its own foreground
notification and MediaSession. The React queue sends serialized commands through
Rust/JNI; native events update the shared player state. Android does not create
a competing HTML audio player or browser MediaSession. System play/pause and
seeking control the decoder directly; next/previous and likes use the app queue
and library. Losing audio focus and unplugging headphones are handled by ExoPlayer.
The WebView analyser/effects path is desktop-only; it is not attached to the native
Android decoder.

Account login uses a separate native auth Activity with persistent WebView cookies
and no Tauri IPC access. It shares the existing token validation and loopback
callback paths. `sp-refresh` uses an offscreen WebView for existing Spotify sessions.
Yandex retains its device-code flow. Actual account completion needs a user-owned
account; successfully opening a login screen alone does not prove that an OAuth
provider accepts every external SSO option.

The updater checks the last commit of the platform's own binary and downloads
that immutable revision. Android never marks an update installed merely because
the package installer opened. The APK remains pending while the user grants
installation permission, then installation resumes when the Activity returns.
The package name is verified before handing the file to Android. The system
package installer validates the update signature. Keep the existing signing key:
changing it breaks in-place upgrades. The current Gradle release configuration
retains the previous signing identity for compatibility; configuring a distinct
store key requires a deliberate migration.

First installation of the repaired Android version may need to be manual because
the old APK's JNI installer bridge was broken. Install over the old application
to preserve its data; do not uninstall it first.

Verified on the Android 15 emulator during development: public SoundCloud playback,
foreground service, native title/artwork/playback state, notification like/unlike,
system play/pause and next-track while on Android's home screen. Full account
completion and the permission/installer round trip still need device testing.
The emulator was stopped at the user's request and must not be restarted without
a new request.
