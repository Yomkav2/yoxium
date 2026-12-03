import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Trophy } from "lucide-react";
import { Cover } from "../components/Cover";
import { CenteredSpinner } from "../components/Spinner";
import { ipc } from "../lib/ipc";
import { cn } from "../lib/format";
import { Link } from "react-router";
import { ErrorNote } from "../components/EmptyState";
import { communityError } from "../lib/community";
import { useYoxiumAuth } from "../lib/yoxiumAuth";
import { useConfig } from "../lib/config";

import { listeningTotal, listeningSources, type ListenStats } from "../lib/listenStats";

type ActivityViewMode = "daily" | "weekly" | "cumulative";

interface DayCell {
  date: Date;
  key: string;
  seconds: number;
  dateStr: string;
  durStr: string;
}

interface WeekColumn {
  weekIndex: number;
  monthName?: string;
  days: (DayCell | null)[];
  totalSeconds: number;
  weekLabel: string;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-syncopate text-xl md:text-2xl font-bold uppercase tracking-wider text-text-1">
      {children}
    </h2>
  );
}

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function hours(sec: number, isRu: boolean = false): string {
  if (sec < 60) return isRu ? `${Math.round(sec)} с` : `${Math.round(sec)}s`;
  if (sec < 3600) return isRu ? `${Math.floor(sec / 60)} мин` : `${Math.floor(sec / 60)}m`;
  return isRu ? `${(sec / 3600).toFixed(1)} ч` : `${(sec / 3600).toFixed(1)}h`;
}

function localizeContext(name: string, isRu: boolean): string {
  const lower = name.toLowerCase();
  if (lower === "my wave") return isRu ? "Моя волна" : "My Wave";
  if (lower === "liked songs") return isRu ? "Любимые треки" : "Liked Songs";
  if (lower.startsWith("playlist")) return isRu ? name.replace(/^playlist/i, "Плейлист") : name;
  return name;
}

function formatDetailed(sec: number, isRu: boolean): string {
  if (sec <= 0) return isRu ? "Нет активности в этот день" : "No activity on this day";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (isRu) {
    if (m === 0) return `${s} сек. прослушивания`;
    if (m < 60) return `${m} мин. ${s > 0 ? `${s} сек. ` : ""}прослушивания`;
    const h = Math.floor(m / 60);
    const remM = m % 60;
    return `${h} ч. ${remM > 0 ? `${remM} мин. ` : ""}прослушивания`;
  }
  if (m === 0) return `${s} sec listened`;
  if (m < 60) return `${m} min ${s > 0 ? `${s}s ` : ""}listened`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM > 0 ? `${remM}m ` : ""}listened`;
}

function useActivityData(days: Record<string, number>, lang: string) {
  return useMemo(() => {
    const today = new Date();
    // Normalize to end of day so all events from today are included
    const todayEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
    // Align to the Monday of the current week (weekday: 0 for Monday, 6 for Sunday)
    const dayOfWeek = (today.getDay() + 6) % 7;
    const curMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dayOfWeek, 0, 0, 0, 0);

    // 53 weeks ensures the current week (including today) is always the final column
    const TOTAL_WEEKS = 53;
    const baseOffsetDays = (TOTAL_WEEKS - 1) * 7;

    const cols: WeekColumn[] = [];
    let lastMonth = -1;
    let runningTotal = 0;
    const weeklyTotals: number[] = [];
    const cumulativeTotals: number[] = [];

    const isRu = lang === "ru";
    const shortMonths = isRu
      ? ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"]
      : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    for (let w = 0; w < TOTAL_WEEKS; w++) {
      const colDays: (DayCell | null)[] = [];
      let weekSec = 0;
      let colMonth: string | undefined = undefined;

      for (let d = 0; d < 7; d++) {
        const offset = -baseOffsetDays + (w * 7 + d);
        // Anchor to noon (12:00) with calendar math to prevent DST +/-1h shifts across midnight
        const cur = new Date(
          curMonday.getFullYear(),
          curMonday.getMonth(),
          curMonday.getDate() + offset,
          12,
          0,
          0
        );
        if (cur > todayEnd) {
          colDays.push(null);
          continue;
        }
        const m = cur.getMonth();
        if (m !== lastMonth && cur.getDate() <= 7) {
          colMonth = shortMonths[m];
          lastMonth = m;
        }

        const key = dateKey(cur);
        const sec = days[key] ?? 0;
        weekSec += sec;

        const dateStr = cur.toLocaleDateString(isRu ? "ru-RU" : "en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        });

        colDays.push({
          date: cur,
          key,
          seconds: sec,
          dateStr,
          durStr: formatDetailed(sec, isRu),
        });
      }

      runningTotal += weekSec;
      weeklyTotals.push(weekSec);
      cumulativeTotals.push(runningTotal);

      cols.push({
        weekIndex: w,
        monthName: colMonth,
        days: colDays,
        totalSeconds: weekSec,
        weekLabel: isRu ? `Неделя ${w + 1}` : `Week ${w + 1}`,
      });
    }

    return { cols, weeklyTotals, cumulativeTotals };
  }, [days, lang]);
}

/** Returns styling for activity cube based on time listened, with accent color and top glare reflection. */
function getCubeAppearance(sec: number) {
  if (sec <= 0) {
    return {
      className: "border border-white/[0.03]",
      style: { backgroundColor: "#0e0f13" },
      hasGloss: false,
    };
  }
  // Up to 30 mins: subtle dark accent with top gloss
  if (sec < 1800) {
    return {
      className: "border",
      style: {
        backgroundColor: "color-mix(in srgb, var(--color-accent) 35%, #050505)",
        borderColor: "color-mix(in srgb, var(--color-accent) 40%, transparent)",
        boxShadow: "0 0 4px color-mix(in srgb, var(--color-accent) 30%, transparent)",
      },
      hasGloss: true,
    };
  }
  // 30 - 60 mins: medium accent with top gloss
  if (sec < 3600) {
    return {
      className: "border",
      style: {
        backgroundColor: "color-mix(in srgb, var(--color-accent) 58%, #050505)",
        borderColor: "color-mix(in srgb, var(--color-accent) 60%, transparent)",
        boxShadow: "0 0 6px color-mix(in srgb, var(--color-accent) 50%, transparent)",
      },
      hasGloss: true,
    };
  }
  // 1 - 3 hours: bright accent with top gloss
  if (sec < 10800) {
    return {
      className: "border",
      style: {
        backgroundColor: "color-mix(in srgb, var(--color-accent) 80%, #050505)",
        borderColor: "color-mix(in srgb, var(--color-accent) 75%, transparent)",
        boxShadow: "0 0 9px color-mix(in srgb, var(--color-accent) 70%, transparent)",
      },
      hasGloss: true,
    };
  }
  // 3+ hours: full dynamic accent with vivid top gloss and glow!
  return {
    className: "border",
    style: {
      backgroundColor: "var(--color-accent)",
      borderColor: "color-mix(in srgb, var(--color-accent) 45%, white)",
      boxShadow: "0 0 14px color-mix(in srgb, var(--color-accent) 90%, transparent)",
    },
    hasGloss: true,
  };
}

/** Pure AMOLED Black GitHub-style listening activity widget. */
function ListeningActivityWidget({ days, isGlass }: { days: Record<string, number>; isGlass?: boolean }) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<ActivityViewMode>("daily");
  const { cols, weeklyTotals, cumulativeTotals } = useActivityData(days, i18n.language);

  // Tooltip position & content state
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    title: string;
    subtitle: string;
  } | null>(null);

  const maxWeekly = Math.max(3600, ...weeklyTotals);
  const maxCumulative = Math.max(3600, ...cumulativeTotals);

  const handleMouseEnter = (e: React.MouseEvent, title: string, subtitle: string) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      x: rect.left + rect.width / 2,
      y: rect.top,
      title,
      subtitle,
    });
  };

  return (
    <div
      className={cn(
        "relative flex flex-col gap-4 rounded-2xl border p-6 shadow-2xl",
        isGlass
          ? "bg-surface-1/75 backdrop-blur-xl border-white/15"
          : "bg-black border-white/10",
      )}
    >
      {/* Floating Tooltip via Portal to avoid backdrop-filter coordinate offsets and compositor drops */}
      {tooltip &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[9999] -translate-x-1/2 -translate-y-[calc(100%+8px)] whitespace-nowrap rounded-lg border border-white/15 floating-surface px-3 py-1.5 text-center text-xs shadow-[0_12px_24px_rgba(0,0,0,0.95)] transition-all duration-75"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            <div className="font-semibold text-text-1">{tooltip.title}</div>
            <div className="text-[11px] font-bold text-accent">{tooltip.subtitle}</div>
          </div>,
          document.body,
        )}

      {/* Header with Title and Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span className="text-sm font-semibold tracking-wide text-text-1">
          {t("stats.widgetTitle")}
        </span>
        <div
          className={cn(
            "inline-flex items-center rounded-full p-1 border self-start sm:self-auto",
            isGlass
              ? "bg-surface-2/60 border-white/10"
              : "bg-[#0c0d10] border-white/10",
          )}
        >
          {(["daily", "weekly", "cumulative"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-all capitalize",
                mode === m
                  ? "bg-[#1f2026] text-white shadow-sm font-semibold"
                  : "text-text-3 hover:text-text-2",
              )}
            >
              {t(`stats.mode.${m}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Main chart / grid area */}
      <div className="min-w-0 w-full">
        <div className="flex min-w-0 w-full flex-col gap-2.5">
          {mode === "daily" && (
            <div className="grid w-full grid-cols-[repeat(53,minmax(0,1fr))] gap-x-[3px]">
              {cols.map((col) => (
                <div key={col.weekIndex} className="grid min-w-0 grid-rows-7 gap-y-[3px]">
                  {col.days.map((cell, j) => {
                    if (cell === null) {
                      return <span key={j} className="aspect-square w-full" />;
                    }
                    const app = getCubeAppearance(cell.seconds);
                    return (
                      <span
                        key={j}
                        onMouseEnter={(e) =>
                          handleMouseEnter(e, cell.dateStr, cell.durStr)
                        }
                        onMouseLeave={() => setTooltip(null)}
                        className={cn(
                          "relative aspect-square w-full min-w-0 rounded-[2px] transition-all cursor-pointer overflow-hidden hover:scale-125 hover:ring-1 hover:ring-white z-0 hover:z-10",
                          app.className,
                        )}
                        style={app.style}
                      >
                        {app.hasGloss && (
                          <span className="pointer-events-none absolute inset-x-0 top-0 h-[38%] bg-gradient-to-b from-white/40 to-transparent rounded-t-[2.5px]" />
                        )}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {mode === "weekly" && (
            <div className="flex h-[95px] items-end gap-1 pt-2">
              {cols.map((col, idx) => {
                const sec = col.totalSeconds;
                const pct = maxWeekly > 0 ? (sec / maxWeekly) * 100 : 0;
                return (
                  <div
                    key={col.weekIndex}
                    onMouseEnter={(e) =>
                      handleMouseEnter(
                        e,
                        i18n.language === "ru" ? `Неделя ${idx + 1}` : `Week ${idx + 1}`,
                        formatDetailed(sec, i18n.language === "ru"),
                      )
                    }
                    onMouseLeave={() => setTooltip(null)}
                    className="group relative flex h-full flex-1 flex-col justify-end cursor-pointer"
                  >
                    <div
                      className={cn(
                        "w-full rounded-t-[2.5px] transition-all relative overflow-hidden",
                        sec === 0
                          ? "h-[2px] bg-[#101115]"
                          : "bg-accent hover:brightness-110",
                      )}
                      style={{
                        height: sec === 0 ? "2px" : `${Math.max(6, pct)}%`,
                        boxShadow: sec > 0 ? "0 0 8px color-mix(in srgb, var(--color-accent) 60%, transparent)" : undefined,
                      }}
                    >
                      {sec > 0 && (
                        <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/40" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {mode === "cumulative" && (
            <div className="flex h-[95px] items-end gap-1 pt-2">
              {cols.map((col, idx) => {
                const total = cumulativeTotals[idx] ?? 0;
                const pct = maxCumulative > 0 ? (total / maxCumulative) * 100 : 0;
                return (
                  <div
                    key={col.weekIndex}
                    onMouseEnter={(e) =>
                      handleMouseEnter(
                        e,
                        i18n.language === "ru"
                          ? `Всего до недели ${idx + 1}`
                          : `Total up to Week ${idx + 1}`,
                        formatDetailed(total, i18n.language === "ru"),
                      )
                    }
                    onMouseLeave={() => setTooltip(null)}
                    className="group relative flex h-full flex-1 flex-col justify-end cursor-pointer"
                  >
                    <div
                      className={cn(
                        "w-full rounded-t-[2px] transition-all relative overflow-hidden",
                        total === 0
                          ? "h-[2px] bg-[#101115]"
                          : "hover:brightness-110",
                      )}
                      style={{
                        height: total === 0 ? "2px" : `${Math.max(4, pct)}%`,
                        background: total > 0 ? "linear-gradient(to top, color-mix(in srgb, var(--color-accent) 20%, black), color-mix(in srgb, var(--color-accent) 65%, black), var(--color-accent))" : undefined,
                      }}
                    >
                      {total > 0 && (
                        <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/40" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Month labels underneath aligned with columns */}
          <div className="grid w-full grid-cols-[repeat(53,minmax(0,1fr))] gap-x-[3px] text-[10px] text-text-3 font-medium select-none">
            {cols.map((col) => (
              <div key={col.weekIndex} className="min-w-0 text-left">
                {col.monthName && (
                  <span className="truncate">{col.monthName}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const DONUT_COLORS = [
  "var(--color-accent)", // Current Accent
  "color-mix(in srgb, var(--color-accent) 75%, black)", // Deep Accent
  "color-mix(in srgb, var(--color-accent) 50%, black)", // Dark Accent
  "#e5e5e5", // Off White
  "#a3a3a3", // Light Gray
  "#525252", // Mid Gray
];

/** Circular SVG Donut diagram for top listening sources. */
function ListeningSourcesDonut({ stats, isGlass }: { stats: ListenStats; isGlass?: boolean }) {
  const { t, i18n } = useTranslation();
  const isRu = i18n.language === "ru";
  const entries = listeningSources(stats);

  const totalSec = entries.reduce((acc, [, s]) => acc + s, 0);

  if (entries.length === 0 || totalSec <= 0) return null;

  const R = 40;
  const C = 2 * Math.PI * R; // ~251.327

  let accumulatedOffset = 0;
  const slices = entries.map(([name, sec], i) => {
    const fraction = sec / totalSec;
    const dash = fraction * C;
    const offset = accumulatedOffset;
    accumulatedOffset += dash;
    const color = DONUT_COLORS[i % DONUT_COLORS.length];
    return {
      name: name === "__other__" ? t("stats.otherSources") : localizeContext(name, isRu),
      sec,
      fraction,
      dash,
      offset,
      color,
    };
  });

  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row items-center gap-6 rounded-2xl border p-6 shadow-2xl",
        isGlass
          ? "bg-surface-1/75 backdrop-blur-xl border-white/15"
          : "bg-black border-white/10",
      )}
    >
      {/* SVG Donut */}
      <div className="relative h-44 w-44 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90 transform">
          {/* Background circle */}
          <circle
            cx="50"
            cy="50"
            r={R}
            className="stroke-[#131417]"
            strokeWidth="11"
            fill="transparent"
          />
          {/* Slices */}
          {slices.map((s, i) => (
            <circle
              key={i}
              cx="50"
              cy="50"
              r={R}
              stroke={s.color}
              strokeWidth="11"
              fill="transparent"
              strokeDasharray={`${Math.max(0.5, s.dash - 1.5)} ${C}`}
              strokeDashoffset={-s.offset}
              strokeLinecap="round"
              className="transition-all duration-500"
            />
          ))}
        </svg>
        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-syncopate uppercase text-base font-bold text-text-1 tabular-nums">
            {(totalSec / 3600).toFixed(1)}{isRu ? " ч" : "h"}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-text-3">
            {t("stats.sourcesTotal", "Total")}
          </span>
        </div>
      </div>

      {/* Legend & details on the right */}
      <div className="flex flex-1 flex-col gap-3.5 min-w-0 w-full">
        {slices.map((s) => (
          <div key={s.name} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[13px]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{
                    backgroundColor: s.color,
                    boxShadow: `0 0 8px color-mix(in srgb, ${s.color} 50%, transparent)`,
                  }}
                />
                <span className="truncate font-medium text-text-1">{s.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums text-text-2 text-xs">
                <span className="font-bold text-text-1">
                  {Math.round(s.fraction * 100)}%
                </span>
                <span className="text-text-3">·</span>
                <span>{hours(s.sec, isRu)}</span>
              </div>
            </div>
            <div
              className={cn(
                "h-1.5 w-full overflow-hidden rounded-full",
                isGlass ? "bg-surface-2/60" : "bg-[#16171b]",
              )}
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.max(4, s.fraction * 100)}%`,
                  backgroundColor: s.color,
                  boxShadow: `0 0 8px color-mix(in srgb, ${s.color} 40%, transparent)`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type LeaderboardTimeframe = "day" | "week" | "month" | "year" | "all-time";

interface LeaderboardUser {
  id: string;
  rank: number;
  name: string;
  seconds: number;
  badge?: string | null;
  avatar?: string | null;
  avatarUrl?: string | null;
  hasPremium?: boolean;
}

function LeaderboardWidget({
  isRu,
  isGlass,
}: {
  isRu: boolean;
  isGlass?: boolean;
}) {
  const { t } = useTranslation();
  const yoxiumUser = useYoxiumAuth((s) => s.user);
  const [timeframe, setTimeframe] = useState<LeaderboardTimeframe>("all-time");

  const [data,setData]=useState<{users:LeaderboardUser[];me:LeaderboardUser|null}|null>(null);
  const [error,setError]=useState<string|null>(null);const [attempt,setAttempt]=useState(0);const [syncFailed,setSyncFailed]=useState(false);
  useEffect(()=>{
    let active=true;let busy=false;
    const load=async()=>{if(busy)return;busy=true;try{
      if(yoxiumUser?.discordId){try{await ipc('community_sync');if(active)setSyncFailed(false);}catch{if(active)setSyncFailed(true);}}
      const result=await ipc<{users:LeaderboardUser[];me:LeaderboardUser|null}>('community_leaderboard',{period:timeframe});
      if(active){setData(result);setError(null);}
    }catch(err){if(active)setError(communityError(err));}finally{busy=false;}};
    setData(null);setError(null);void load();const timer=setInterval(()=>{if(!document.hidden)void load();},60_000);
    return()=>{active=false;clearInterval(timer);};
  },[timeframe,yoxiumUser?.discordId,attempt]);
  const users=data?.users??[];
  const currentUserDisplayName = yoxiumUser?.displayName || yoxiumUser?.username || "You";

  return (
    <div
      className="flex min-w-0 flex-col gap-5"
    >
      <div className="flex items-center gap-2.5">
        <Trophy size={18} className="text-yellow-400" />
        <span className="font-syncopate uppercase tracking-wider text-xs md:text-sm font-bold text-text-1">
          {t("stats.leaderboardTitle", "TOP LISTENERS")}
        </span>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
        <nav aria-label={t("stats.leaderboardPeriods", "Leaderboard period")} className="flex divide-x divide-white/10 overflow-x-auto lg:flex-col lg:divide-x-0 lg:divide-y">
          {(
            [
              ["day", t("stats.timeDay", "Today")],
              ["week", t("stats.timeWeek", "This Week")],
              ["month", t("stats.timeMonth", "This Month")],
              ["year", t("stats.timeYear", "This Year")],
              ["all-time", t("stats.timeAll", "All Time")],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={timeframe === key}
              onClick={() => setTimeframe(key)}
              className={cn(
                "relative flex h-10 shrink-0 items-center px-3 text-left text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap lg:w-full",
                timeframe === key ? "text-accent" : "text-text-3 hover:text-text-1",
              )}
            >
              {timeframe === key && <span className="absolute inset-y-2 left-0 w-0.5 bg-accent" />}
              {label}
            </button>
          ))}
        </nav>

        <div className={cn("min-w-0 overflow-hidden border", isGlass ? "border-white/15" : "border-white/10")}>
          <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 text-[11px] text-text-3">
            <span className="min-w-0 flex-1">{timeframe === "day" ? t("stats.timeDay") : timeframe === "week" ? t("stats.timeWeek") : timeframe === "month" ? t("stats.timeMonth") : timeframe === "year" ? t("stats.timeYear") : t("stats.timeAll")}</span>
          </div>
          <div className="min-h-24">
            {error ? <ErrorNote message={t(error)} onRetry={() => setAttempt((n) => n + 1)} /> : !data ? <CenteredSpinner /> : !users.length ? <p className="p-4 text-sm text-text-3">{t("stats.leaderboardEmpty")}</p> : null}
            {users.length > 0 && (
              <div className="flex flex-col divide-y divide-white/10">
                {users.map((u) => (
                  <div key={u.id} className="flex min-w-0 items-center gap-3 px-3 py-2.5">
                    <span className={cn("w-8 shrink-0 text-center font-mono text-sm font-bold tabular-nums", u.rank === 1 ? "text-accent" : "text-text-3")}>
                      {String(u.rank).padStart(2, "0")}
                    </span>
                    {(u.avatarUrl || u.avatar) ? <img src={u.avatarUrl || u.avatar || ""} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" loading="lazy"/> : <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-bold text-text-2">{u.name.slice(0, 1).toUpperCase()}</div>}
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-text-1">{u.name}</span>
                      {u.hasPremium === true && <span className="text-[10px] font-semibold text-accent">PREMIUM</span>}
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-text-2">{hours(u.seconds, isRu)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {syncFailed && <p className="text-xs text-text-3">{t("stats.leaderboardSyncFailed")}</p>}

      {/* Current User Status footer */}
      <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs text-text-3">
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
          <span>{t("stats.yourPosition", "Your Activity")}:</span>
          {yoxiumUser ? <span className="truncate font-semibold text-text-1">{currentUserDisplayName}{data?.me ? ` · #${data.me.rank}` : ""}</span> : <Link to="/settings" className="text-text-1 hover:underline">{t("stats.leaderboardLogin")}</Link>}
        </span>
        <span className="shrink-0 font-bold tabular-nums text-accent">{yoxiumUser && data?.me ? hours(data.me.seconds, isRu) : "—"}</span>
      </div>
    </div>
  );
}

export function Stats() {
  const { t, i18n } = useTranslation();
  const isRu = i18n.language === "ru";
  const [stats, setStats] = useState<ListenStats | null>(null);
  const isGlass = useConfig((s) => s.config.bgStyle === "glass");
  const user = useYoxiumAuth((s) => s.user);
  const [trackView, setTrackView] = useState<"top" | "all">("top");

  useEffect(() => {
    void ipc<ListenStats>("stats_get")
      .then(setStats)
      .catch(() => setStats({ days: {}, tracks: {}, contexts: {} }));
  }, []);

  if (!stats) return <CenteredSpinner />;

  const totalSeconds = listeningTotal(stats);
  const totalHours = (totalSeconds / 3600).toFixed(1);
  const allTracks = Object.entries(stats.tracks).sort(([, a], [, b]) => b.seconds - a.seconds);
  const topTracks = trackView === "top" ? allTracks.slice(0, 8) : allTracks;
  const topContexts = listeningSources(stats);
  const displayName = user?.displayName || user?.username || t("stats.title");

  return (
    <div className="flex max-w-7xl flex-col gap-8 p-4 sm:p-6 fade-in">
      <div className="grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
        <section className="min-w-0">
          <header className="mb-6 flex min-w-0 items-center gap-5">
            {user?.avatar ? <img src={user.avatar} alt="" className="h-28 w-28 shrink-0 rounded-full object-cover sm:h-36 sm:w-36"/> : <div className="grid h-28 w-28 shrink-0 place-items-center rounded-full bg-surface-2 text-3xl font-bold text-text-2 sm:h-36 sm:w-36">{displayName.slice(0, 1).toUpperCase()}</div>}
            <div className="min-w-0">
              <h1 className="break-words font-syncopate text-xl font-extrabold uppercase tracking-wider text-text-1 sm:text-2xl">{displayName}</h1>
              <p className="mt-1 truncate text-sm text-text-3">{user?.username ? `@${user.username}` : t("stats.title")}</p>
              <p className="mt-3 text-sm text-text-2">{t("stats.totalHours")}: <span className="font-bold tabular-nums text-text-1">{totalHours} {isRu ? "ч" : "h"}</span></p>
            </div>
          </header>

          <div className="flex min-w-0 flex-col">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-sm font-semibold text-text-1">{t("stats.topTracks")}</span>
              <div className="flex shrink-0 divide-x divide-white/10 text-xs">
                <button type="button" aria-pressed={trackView === "top"} onClick={() => setTrackView("top")} className={cn("px-3 py-1 text-text-3 transition-colors hover:text-text-1", trackView === "top" && "text-accent")}>{t("stats.topTracks", "Топ")}</button>
                <button type="button" aria-pressed={trackView === "all"} onClick={() => setTrackView("all")} className={cn("px-3 py-1 text-text-3 transition-colors hover:text-text-1", trackView === "all" && "text-accent")}>{t("stats.allTracks", "Все")}</button>
              </div>
            </div>
            {topTracks.length ? <div className="flex max-h-[34rem] min-w-0 flex-col divide-y divide-white/10 overflow-y-auto">
              {topTracks.map(([key, track], index) => <div key={key} className="flex min-w-0 items-center gap-2.5 py-2">
                <span className="w-5 shrink-0 text-center text-xs font-semibold tabular-nums text-text-3">{index + 1}</span>
                <Cover src={track.cover} size={34} rounded="rounded" />
                <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-text-1">{track.title}</p><p className="truncate text-[11px] text-text-2">{track.artist}</p></div>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-text-2">{hours(track.seconds, isRu)}</span>
              </div>)}
            </div> : <p className="text-sm text-text-3">{t("stats.empty")}</p>}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-7">
          <section className="min-w-0"><ListeningActivityWidget days={stats.days} isGlass={isGlass} /></section>
          {topContexts.length > 0 && <section className="min-w-0 flex flex-col gap-3"><SectionTitle>{t("stats.topSources")}</SectionTitle><ListeningSourcesDonut stats={stats} isGlass={isGlass} /></section>}
        </div>
      </div>

      <section className="flex min-w-0 flex-col gap-4">
        <SectionTitle>{t("stats.leaderboard", "LEADERBOARD")}</SectionTitle>
        <LeaderboardWidget isRu={isRu} isGlass={isGlass} />
      </section>
      {totalSeconds === 0 && <p className="text-sm text-text-3">{t("stats.empty")}</p>}
    </div>
  );
}
