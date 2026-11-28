import { create } from "zustand";

interface QueueDrawerState {
  open: boolean;
  revealCurrent: number;
  showCurrent: () => void;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

export const useQueueDrawer = create<QueueDrawerState>((set) => ({
  open: false,
  revealCurrent: 0,
  showCurrent: () => set((state) => ({ open: true, revealCurrent: state.revealCurrent + 1 })),
  setOpen: (open) => set({ open }),
  toggle: () => set((state) => ({ open: !state.open })),
}));
