import { createPortal } from "react-dom";
import { menuPosition } from "../lib/menuPosition";
import { Check, Moon, Timer, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePlayer } from "../lib/player";
import { cn } from "../lib/format";

export function SleepTimerMenu() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos,setPos] = useState({x:8,y:8});
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{const anchor=containerRef.current?.getBoundingClientRect(),menu=menuRef.current?.getBoundingClientRect();if(anchor&&menu)setPos(menuPosition(anchor.right-menu.width,anchor.bottom+8,menu.width,menu.height,innerWidth,innerHeight,anchor.top>=menu.height+16?anchor.top:null));};
    place();window.addEventListener('resize',place);return()=>window.removeEventListener('resize',place);
  },[open]);

  const sleepTimerEndsAt = usePlayer((s) => s.sleepTimerEndsAt);
  const sleepAtTrackEnd = usePlayer((s) => s.sleepAtTrackEnd);
  const setSleepTimer = usePlayer((s) => s.setSleepTimer);

  const [remainingMin, setRemainingMin] = useState<number | null>(null);

  useEffect(() => {
    const update = () => {
      if (sleepTimerEndsAt) {
        const ms = sleepTimerEndsAt - Date.now();
        setRemainingMin(ms > 0 ? Math.ceil(ms / 60000) : null);
      } else {
        setRemainingMin(null);
      }
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [sleepTimerEndsAt]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  const isActive = Boolean(sleepTimerEndsAt || sleepAtTrackEnd);

  const options: { label: string; value: number | "track" | null }[] = [
    { label: t("timer.off", "Off"), value: null },
    { label: t("timer.15m", "15 minutes"), value: 15 },
    { label: t("timer.30m", "30 minutes"), value: 30 },
    { label: t("timer.45m", "45 minutes"), value: 45 },
    { label: t("timer.60m", "60 minutes"), value: 60 },
    { label: t("timer.endOfTrack", "End of this track"), value: "track" },
  ];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={
          isActive
            ? sleepAtTrackEnd
              ? t("timer.stoppingAtEnd", "Sleep timer: at track end")
              : t("timer.minutesLeft", { count: remainingMin, defaultValue: `${remainingMin}m left` })
            : t("timer.sleepTimer", "Sleep Timer")
        }
        aria-label={t("timer.sleepTimer", "Sleep Timer")}
        className={cn(
          "relative grid h-8 w-8 place-items-center rounded-lg transition-colors hover:bg-surface-2",
          isActive ? "text-accent" : "text-text-3 hover:text-text-1",
        )}
      >
        <Moon size={16} />
        {isActive && (
          <span className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
        )}
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          style={{left:pos.x,top:pos.y}}
          role="menu"
          className="fixed w-48 rounded-xl border border-white/10 floating-surface p-1.5 shadow-2xl z-[80] fade-in"
        >
          <div className="flex items-center justify-between px-2 py-1 border-b border-white/10 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-3 flex items-center gap-1.5">
              <Timer size={12} />
              {t("timer.sleepTimer", "Sleep Timer")}
            </span>
            <button
              onClick={() => setOpen(false)}
              className="text-text-3 hover:text-white"
            >
              <X size={12} />
            </button>
          </div>

          <div className="flex flex-col gap-0.5">
            {options.map((opt) => {
              const selected =
                opt.value === null
                  ? !sleepTimerEndsAt && !sleepAtTrackEnd
                  : opt.value === "track"
                  ? sleepAtTrackEnd
                  : typeof opt.value === "number" &&
                    sleepTimerEndsAt != null &&
                    remainingMin != null &&
                    Math.abs(remainingMin - opt.value) <= 1;

              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => {
                    setSleepTimer(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors hover:bg-surface-2",
                    selected ? "text-accent font-semibold" : "text-text-1",
                  )}
                >
                  <span>{opt.label}</span>
                  {selected && <Check size={13} className="text-accent" />}
                </button>
              );
            })}
          </div>
        </div>, document.body
      )}
    </div>
  );
}
