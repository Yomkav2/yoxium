import { useEffect } from "react";
import { useToast } from "../lib/albums";

/** Small bottom-center notification; auto-hides after a few seconds. */
export function Toast() {
  const message = useToast((s) => s.message);
  const hide = useToast((s) => s.hide);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(hide, 3500);
    return () => clearTimeout(timer);
  }, [message, hide]);

  if (!message) return null;

  return (
    <div
      role="status"
      className="fixed bottom-28 left-1/2 z-50 max-w-md -translate-x-1/2 rounded-lg border border-line floating-surface px-4 py-2.5 text-[13px] text-text-1 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.9)] fade-in"
    >
      <span className="line-clamp-2">{message}</span>
    </div>
  );
}
