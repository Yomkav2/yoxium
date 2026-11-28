import { useState, type MouseEvent } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { inTauri, ipc } from "../lib/ipc";
import { useToast } from "../lib/albums";
import type { Track } from "../lib/types";

export function CopyTrackTitleButton({ track, className = "", alwaysVisible = false }: { track: Track; className?: string; alwaysVisible?: boolean }) {
  const { t } = useTranslation();
  const toast = useToast((s) => s.show);
  const [copied, setCopied] = useState(false);
  const copy = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    try {
      if (inTauri) await ipc("copy_track_title", { track });
      else await navigator.clipboard.writeText(`${track.title} — ${track.artist}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1000);
      toast(t("menu.titleCopied"));
    } catch {
      toast(t("common.error"));
    }
  };
  return <button type="button" aria-label={t("menu.copyTitle")} title={t("menu.copyTitle")} onClick={copy} className={`grid h-6 w-6 shrink-0 place-items-center text-text-3 transition-colors hover:text-accent ${alwaysVisible ? "opacity-70" : "opacity-0 group-hover:opacity-100 max-sm:opacity-60"} ${className}`}>
    {copied ? <Check size={13} /> : <Copy size={13} />}
  </button>;
}
