import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/format";
import { useTranslation } from "react-i18next";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon: Icon, title, hint, action }: EmptyStateProps) {
  return (
    <div className="flex h-full min-h-56 flex-col items-center justify-center gap-3 px-6 py-10 text-center fade-in">
      <div className="grid h-12 w-12 place-items-center rounded-xl bg-surface-2 raised">
        <Icon size={22} className="text-text-2" strokeWidth={1.8} />
      </div>
      <div>
        <p className="text-sm font-medium text-text-1">{title}</p>
        {hint && <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-text-2">{hint}</p>}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-6 py-10 text-center fade-in",
      )}
    >
      <p className="text-sm text-text-2">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="rounded-lg bg-surface-2 px-4 py-1.5 text-sm font-medium text-text-1 raised transition-colors hover:bg-surface-3"
        >
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}
