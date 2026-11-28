import { House, Radio, Search, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";
import { cn } from "../lib/format";
import { ProviderNavPopover } from "./ProviderNavPopover";

export function LiquidGlassBottomNav() {
  const { t } = useTranslation();

  const navItems = [
    { to: "/", label: t("nav.home", "Home"), icon: House },
    { to: "/stations", label: t("nav.mobileStations"), icon: Radio },
    { to: "/search", label: t("nav.search", "Search"), icon: Search },
    { to: "/liked", label: t("nav.mobileLiked"), kind: "liked" as const },
    { to: "/playlists", label: t("nav.mobileLibrary"), kind: "playlists" as const },
    { to: "/settings", label: t("nav.settings", "Settings"), icon: Settings },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+8px)] inset-x-2 z-40 mx-auto flex h-16 max-w-lg items-center rounded-md border border-white/10 bg-[#101010]/95 px-1 backdrop-blur-xl"
    >
      {navItems.map((item) => item.kind ? (
        <ProviderNavPopover key={item.to} kind={item.kind} label={item.label} mobile className="relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-sm transition-colors" />
      ) : (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          className={({ isActive }) =>
            cn(
              "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-sm transition-colors active:bg-white/10",
              isActive
                ? "text-accent"
                : "text-text-3 hover:text-text-1 hover:bg-white/5",
            )
          }
        >
          {({ isActive }) => {
            const Icon = item.icon!;
            return (
            <>
              <div
                className={cn(
                  "relative grid h-7 w-10 place-items-center",
                  isActive
                    ? "text-accent"
                    : "text-text-3",
                )}
              >
                <Icon
                  size={21}
                  strokeWidth={isActive ? 2.3 : 1.8}
                  className={cn(
                    "transition-transform",
                    isActive && "scale-105",
                  )}
                />
              </div>
              <span
                className={cn(
                  "w-full truncate px-0.5 text-center text-[10px] font-medium leading-none",
                  isActive ? "text-accent font-bold" : "text-text-3 opacity-80",
                )}
              >
                  {item.label}
              </span>
            </>
          );}}
        </NavLink>
      ))}
    </nav>
  );
}
