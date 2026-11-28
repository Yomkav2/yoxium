import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { Track } from "./types";
import { registerTrackReveal } from "./trackReveal";

export function useTrackReveal(tracks: Track[], limit: number, setLimit: Dispatch<SetStateAction<number>>, pageSize: number, enabled = true) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<{ key: string } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    return registerTrackReveal((key) => {
      const index = tracks.findIndex((track) => `${track.provider}:${track.id}` === key);
      if (index < 0) return false;
      // Render some rows after the target too, so it can land in the viewport's centre.
      setLimit((value) => Math.max(value, Math.min(tracks.length, index + pageSize)));
      setPending({ key });
      return true;
    });
  }, [tracks, setLimit, pageSize, enabled]);
  useEffect(() => {
    if (!pending || !enabled) return;
    const row = Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-track-key]") ?? [])
      .find((element) => element.dataset.trackKey === pending.key);
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    row.focus({ preventScroll: true });
    setPending(null);
  }, [pending, limit, enabled]);
  return rootRef;
}
