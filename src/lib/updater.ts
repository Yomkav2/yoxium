import { create } from "zustand";
import { inTauri, ipc } from "./ipc";

export interface UpdateInfo {
  hasUpdate: boolean;
  commitId: string;
  commitMessage: string;
  downloadUrl: string;
  filename: string;
  date: string;
}

interface UpdaterState {
  update: UpdateInfo | null;
  bannerVisible: boolean;
  dialogOpen: boolean;
  checking: boolean;
  check: (isBackground?: boolean, force?: boolean) => Promise<void>;
  openDialog: () => void;
  closeDialog: () => void;
  dismissBanner: () => void;
  applyUpdate: () => Promise<void>;
}

export const useUpdater = create<UpdaterState>((set, get) => ({
  update: null,
  bannerVisible: false,
  dialogOpen: false,
  checking: false,

  check: async (isBackground = false, force = false) => {
    if (!inTauri || get().checking) return;
    set({ checking: true });
    try {
      const res = await ipc<UpdateInfo | null>("check_for_updates", { force });
      if (res?.hasUpdate) {
        set({
          update: res,
          bannerVisible: true,
          // If first check at launch, don't open modal abruptly if user is already interacting;
          // show the top banner, or open dialog if user clicked check
          dialogOpen: !isBackground && false,
          checking: false,
        });
      } else {
        // A manual refresh must not erase a known update if the network returns
        // an empty/stale history response.
        if (isBackground) set({ update: null, bannerVisible: false, checking: false });
        else set({ checking: false });
      }
    } catch {
      set({ checking: false });
    }
  },

  openDialog: () => set({ dialogOpen: true }),
  closeDialog: () => set({ dialogOpen: false }),

  dismissBanner: () => {
    const { update } = get();
    if (update) {
      void ipc("dismiss_update", { commitId: update.commitId }).catch(() => {});
    }
    set({ bannerVisible: false });
  },

  applyUpdate: async () => {
    const { update } = get();
    if (!update) return;
    await ipc<string>("apply_update", {
      url: update.downloadUrl,
      filename: update.filename,
      commitId: update.commitId,
    });
  },
}));

/** Starts initial and periodic (every 15 min) update polling while app is running */
export function startPeriodicUpdateCheck(): () => void {
  if (!inTauri) return () => {};

  // Initial check after 3 seconds
  const initialTimer = setTimeout(() => {
    void useUpdater.getState().check(false);
  }, 3000);

  // Periodic check every 15 minutes
  const interval = setInterval(() => {
    void useUpdater.getState().check(true);
  }, 15 * 60 * 1000);

  return () => {
    clearTimeout(initialTimer);
    clearInterval(interval);
  };
}
