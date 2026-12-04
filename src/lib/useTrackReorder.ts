import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

/** A short hold distinguishes moving a track from playing it or scrolling. */
export function useTrackReorder(move?: (from: number, to: number) => void, sharedRef?: RefObject<HTMLDivElement | null>) {
  const internalRef = useRef<HTMLDivElement>(null);
  const ref = sharedRef ?? internalRef;
  const gesture = useRef<{ from: number; to: number; x: number; y: number; id: number; active: boolean; touch: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClick = useRef(false);
  const [target, setTarget] = useState<number | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    gesture.current = null;
    setTarget(null);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const rootProps = {
    ref,
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!move || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      const row = (e.target as HTMLElement).closest<HTMLElement>("[data-reorder-index]");
      if (!row) return;
      const from = Number(row.dataset.reorderIndex);
      const to = from + (e.key === "ArrowUp" ? -1 : 1);
      if (ref.current?.querySelector(`[data-reorder-index="${to}"]`)) { e.preventDefault(); move(from, to); }
    },
    onDragStart: (e: React.DragEvent) => { if (move) e.preventDefault(); },
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      suppressClick.current = false;
      if (!move || e.button !== 0 || (e.target as HTMLElement).closest("button,a,input")) return;
      const row = (e.target as HTMLElement).closest<HTMLElement>("[data-reorder-index]");
      if (!row || !ref.current?.contains(row)) return;
      if (row.querySelector("[data-track-drag-handle]") && !(e.target as HTMLElement).closest("[data-track-drag-handle]")) return;
      cancel();
      const from = Number(row.dataset.reorderIndex);
      const touch = e.pointerType === "touch";
      gesture.current = { from, to: from, x: e.clientX, y: e.clientY, id: e.pointerId, active: false, touch };
      const activate = () => {
        const g = gesture.current;
        if (!g || !ref.current) return;
        g.active = true;
        suppressClick.current = true;
        ref.current.setPointerCapture(g.id);
        setTarget(g.from);
      };
      if (touch) timer.current = setTimeout(activate, 350);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const g = gesture.current;
      if (!g || g.id !== e.pointerId) return;
      if (!g.active) {
        const distance = Math.hypot(e.clientX - g.x, e.clientY - g.y);
        if (distance > 8 && !g.touch) {
          if (timer.current) clearTimeout(timer.current);
          g.active = true;
          suppressClick.current = true;
          ref.current?.setPointerCapture(g.id);
          setTarget(g.from);
        } else if (distance > 8) cancel();
        return;
      }
      e.preventDefault();
      const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-reorder-index]");
      if (row && ref.current?.contains(row)) { g.to = Number(row.dataset.reorderIndex); setTarget(g.to); }
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const g = gesture.current;
      if (!g || g.id !== e.pointerId) return;
      if (g.active && g.from !== g.to) move?.(g.from, g.to);
      cancel();
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onClickCapture: (e: React.MouseEvent) => { if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); suppressClick.current = false; } },
  };
  const rowProps = (index: number) => ({ "data-reorder-index": index, style: { boxShadow: target === index ? "inset 0 1px 0 rgba(255,255,255,.35)" : undefined } });
  return { rootProps, rowProps };
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length || !Number.isInteger(from) || !Number.isInteger(to)) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
