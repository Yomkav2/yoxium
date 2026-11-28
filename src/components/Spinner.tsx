import { Loader2 } from "lucide-react";
import { cn } from "../lib/format";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("spinner text-text-2", className)} size={22} />;
}

export function CenteredSpinner({ label }: { label?: string }) {
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 text-text-2">
      <Spinner />
      {label && <span className="text-sm">{label}</span>}
    </div>
  );
}
