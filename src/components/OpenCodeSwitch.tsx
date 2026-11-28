import { cn } from "../lib/format";

export function OpenCodeSwitch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn(
        "group relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-lg p-0.5 border raised transition-colors duration-200 outline-none",
        "focus-visible:ring-2 focus-visible:ring-white/20",
        on
          ? "border-accent/60 bg-accent/20"
          : "border-white/10 bg-surface-2 hover:bg-surface-3",
      )}
    >
      <span
        className={cn(
          "pointer-events-none block h-5.5 w-5.5 rounded-md raised shadow-sm transition-transform duration-200 ease-out will-change-transform",
          on
            ? "translate-x-5 bg-accent text-white shadow-[0_0_10px_var(--color-accent-glow,rgba(225,45,45,0.4))]"
            : "translate-x-0 bg-surface-3 border border-white/10 group-hover:bg-elevated",
        )}
      />
    </button>
  );
}
