import type { ButtonHTMLAttributes } from "react";
import { cn } from "../lib/format";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accent-tinted state (loop on, shuffle on, …). */
  active?: boolean;
}

export function IconButton({ active, className, type, children, ...rest }: IconButtonProps) {
  return (
    <button
      type={type ?? "button"}
      aria-pressed={active}
      className={cn(
        "relative grid place-items-center rounded-lg p-2 transition-all duration-200 outline-none",
        "disabled:cursor-default disabled:text-text-3 disabled:hover:bg-transparent disabled:hover:text-text-3",
        active
          ? "text-accent hover:text-accent-strong hover:bg-surface-2"
          : "text-text-2 hover:bg-surface-2 hover:text-text-1",
        className,
      )}
      {...rest}
    >
      {children}
      {active && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 left-1/2 -translate-x-1/2 h-1 w-1 rounded-full bg-accent"
        />
      )}
    </button>
  );
}
