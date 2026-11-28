import { create } from "zustand";

interface EqualizerModalState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

export const useEqualizerModal = create<EqualizerModalState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggle: () => set((state) => ({ open: !state.open })),
}));
