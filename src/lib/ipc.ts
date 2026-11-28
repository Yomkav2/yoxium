import { withLocalMetadata } from "./localTrackMetadata";
import { invoke } from "@tauri-apps/api/core";

export const inTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Typed IPC call; rejects with the backend error string. */
export function ipc<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inTauri) {
    return Promise.reject(new Error("not-in-tauri"));
  }
  return invoke<T>(cmd, args).then(withLocalMetadata);
}

/** Maps raw backend errors to i18n keys when they match, else passes through. */
export function errorKey(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const known = [
    "yandex_not_connected",
    "hls_stream_not_supported_yet",
    "invalid_token",
    "empty_token",
    "audio_error",
    "sc_unavailable",
    "not-in-tauri",
  ];
  if (known.some((k) => raw.includes(k))) {
    return raw.includes("not-in-tauri") ? "errors.not-in-tauri" : `errors.${raw}`;
  }
  return "common.error";
}
