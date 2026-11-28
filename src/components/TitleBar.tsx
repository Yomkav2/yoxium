import { getCurrentWindow } from "@tauri-apps/api/window";
import { ChevronLeft, ChevronRight, Minus, Square, X } from "lucide-react";
import { useNavigate } from "react-router";
import emblem from "../assets/emblem.png";
import { inTauri } from "../lib/ipc";
import { cn } from "../lib/format";
import { useIsMobile } from "../lib/useIsMobile";

function WinButton({
  onClick,
  danger,
  label,
  children,
}: {
  onClick: () => void;
  danger?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "grid w-11 place-items-center text-text-2 transition-colors",
        danger ? "hover:bg-accent hover:text-white" : "hover:bg-surface-3 hover:text-text-1",
      )}
    >
      {children}
    </button>
  );
}

export function TitleBar() {
  const win = inTauri ? getCurrentWindow() : null;
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  return (
    <header
      data-tauri-drag-region
      className={cn(
        "relative z-20 flex shrink-0 items-stretch justify-between overflow-hidden border-b border-line glass-surface bg-surface-1/70 backdrop-blur-xl transition-all",
        isMobile
          ? "pt-[env(safe-area-inset-top,0px)] h-[calc(48px+env(safe-area-inset-top,0px))]"
          : "h-12",
      )}
    >
      {/* Accent glow bleeding from the logo corner, inside the bar itself. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-[140px]"
        style={{
          background:
            "radial-gradient(100px 50px at 28px 50%, color-mix(in srgb, var(--color-accent) 9%, transparent), color-mix(in srgb, var(--color-accent) 2%, transparent) 60%, transparent 80%)",
        }}
      />

      <div className="relative flex items-center gap-3 px-3 sm:px-4">
        {/* Brand & Emblem */}
        <div data-tauri-drag-region className="flex items-center gap-2.5 sm:gap-3 cursor-default select-none">
          <div
            className="h-[20px] w-[24px] sm:h-[22px] sm:w-[26px] shrink-0 bg-accent transition-colors"
            style={{
              maskImage: `url(${emblem})`,
              WebkitMaskImage: `url(${emblem})`,
              maskSize: "contain",
              WebkitMaskSize: "contain",
              maskRepeat: "no-repeat",
              WebkitMaskRepeat: "no-repeat",
              maskPosition: "center",
              WebkitMaskPosition: "center",
            }}
            aria-label="Yoxium emblem"
          />
          <span className="font-display select-none text-[12px] sm:text-[13px] font-bold tracking-[0.38em] sm:tracking-[0.42em] text-text-1">
            YOXIUM
          </span>
        </div>

        {/* Navigation arrows (Back / Forward) */}
        <div className="flex items-center gap-1 border-l border-white/10 pl-2 sm:pl-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            title="Back"
            className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2/70 text-text-2 hover:bg-surface-3 hover:text-white transition-colors border border-white/5 active:scale-95 cursor-pointer"
          >
            <ChevronLeft size={16} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            onClick={() => navigate(1)}
            title="Forward"
            className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2/70 text-text-2 hover:bg-surface-3 hover:text-white transition-colors border border-white/5 active:scale-95 cursor-pointer"
          >
            <ChevronRight size={16} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {!isMobile && (
        <div className="relative flex items-stretch">
          <WinButton label="Minimize" onClick={() => void win?.minimize()}>
            <Minus size={15} />
          </WinButton>
          <WinButton label="Maximize" onClick={() => void win?.toggleMaximize()}>
            <Square size={11} strokeWidth={2.4} />
          </WinButton>
          <WinButton label="Close" danger onClick={() => void win?.close()}>
            <X size={16} />
          </WinButton>
        </div>
      )}
    </header>
  );
}
