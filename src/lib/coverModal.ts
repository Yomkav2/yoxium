import { create } from "zustand";
import type { Track } from "./types";

interface CoverModalState {
  open: boolean;
  src: string | null;
  track: Track | null;
  show: (coverOrTrack: string | Track, track?: Track) => void;
  hide: () => void;
}

export function getHighResCover(src: string | null | undefined): string | null {
  if (!src) return null;
  // Yandex: replace e.g. 400x400 with 1000x1000
  if (src.includes("yandex.net/get-music-content/")) {
    return src.replace(/\/\d+x\d+$/, "/1000x1000");
  }
  // SoundCloud: replace large with t500x500
  if (src.includes("sndcdn.com")) {
    return src.replace("-large.jpg", "-t500x500.jpg");
  }
  // Deezer: upgrade to 1000x1000
  if (src.includes("dzcdn.net/images/")) {
    return src.replace(/\/\d+x\d+/, "/1000x1000");
  }
  // YouTube Music: upgrade thumbnail resolution
  if (src.includes("googleusercontent.com") && src.includes("=w") && src.includes("-h")) {
    return src.replace(/=w\d+-h\d+/, "=w544-h544");
  }
  return src;
}

export const useCoverModal = create<CoverModalState>((set) => ({
  open: false,
  src: null,
  track: null,
  show: (coverOrTrack, track) => {
    if (typeof coverOrTrack === "string") {
      set({ open: true, src: coverOrTrack, track: track || null });
    } else {
      set({ open: true, src: coverOrTrack.cover || null, track: coverOrTrack });
    }
  },
  hide: () => set({ open: false, src: null, track: null }),
}));
