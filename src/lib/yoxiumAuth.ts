import { isAndroid } from "./androidAudio";
import { create } from "zustand";
import { openUrl } from "@tauri-apps/plugin-opener";
import { inTauri, ipc } from "./ipc";
import { listen } from "@tauri-apps/api/event";
import { useConfig } from "./config";
import type { YoxiumAccount } from "./types";

interface YoxiumAuthState {
  user: YoxiumAccount | null;
  loaded: boolean;
  loggingIn: boolean;
  load: () => Promise<void>;
  startLogin: () => Promise<void>;
  logout: () => Promise<void>;
}

let invalidationListenerStarted = false;
let authRequest = 0;

export const useYoxiumAuth = create<YoxiumAuthState>((set, get) => ({
  user: null,
  loaded: false,
  loggingIn: false,

  load: async () => {
    if (get().loggingIn) return;
    const request = ++authRequest;
    if (inTauri && !invalidationListenerStarted) {
      invalidationListenerStarted = true;
      await listen("yoxium-account-invalidated", () => {
        // Events can arrive after a newer login; re-read the authoritative session.
        void get().load();
      }).catch(() => { invalidationListenerStarted = false; });
    }
    const saved = useConfig.getState().config.yoxiumUser ?? null;
    if (saved && !get().loaded) set({ user: saved });
    try {
      const user = await ipc<YoxiumAccount | null>("yoxium_account_status");
      if (request !== authRequest) return;
      set({ user, loaded: true });
      if (!user) await useConfig.getState().load();
    } catch {
      if (request === authRequest) set({ loaded: true });
    }
  },

  startLogin: async () => {
    if (get().loggingIn) return;
    const request = ++authRequest;
    set({ loggingIn: true });
    try {
      const url = await ipc<string>("yoxium_login_url");
      if (request !== authRequest) return;
      if (isAndroid) await ipc("yoxium_android_login");
      else await openUrl(url);

      const start = Date.now();
      while (request === authRequest && Date.now() - start < 180_000) {
        await new Promise((r) => setTimeout(r, 1000));
        if (request !== authRequest) break;
        try {
          const user = await ipc<YoxiumAccount | null>("yoxium_login_poll");
          if (user && request === authRequest) {
            ++authRequest;
            set({ user, loaded: true, loggingIn: false });
            void useConfig.getState().load();
            return;
          }
        } catch {
          break;
        }
      }
    } finally {
      if (request === authRequest) set({ loggingIn: false });
    }
  },

  logout: async () => {
    const request = ++authRequest;
    try {
      await ipc("yoxium_logout");
    } finally {
      if (request === authRequest) {
        set({ user: null, loggingIn: false });
        void useConfig.getState().load();
      }
    }
  },
}));
