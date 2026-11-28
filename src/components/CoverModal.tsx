import { Copy, Download, ExternalLink, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getHighResCover, useCoverModal } from "../lib/coverModal";
import { useToast } from "../lib/albums";
import { cn } from "../lib/format";
import { ArtistLinks } from "./ArtistLinks";

export function CoverModal() {
  const { t } = useTranslation();
  const { open, src, track, hide } = useCoverModal();
  const toast = useToast((s) => s.show);

  const [closing, setClosing] = useState(false);
  const [mounted, setMounted] = useState(open);
  const [content, setContent] = useState({ src, track });
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleClose = useCallback(() => {
    if (closeTimer.current !== null) return;
    setClosing(true);
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      setMounted(false);
      hide();
    }, 200);
  }, [hide]);

  useEffect(() => {
    if (open) {
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
      closeTimer.current = null;
      setContent({ src, track });
      setMounted(true);
      setClosing(false);
    } else {
      handleClose();
    }
  }, [open, src, track, handleClose]);

  useEffect(() => () => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, handleClose]);

  if (!mounted || !content.src) return null;

  const highResSrc = getHighResCover(content.src);

  const handleCopy = async () => {
    if (!highResSrc) return;
    try {
      const resp = await fetch(highResSrc);
      const blob = await resp.blob();
      const img = new Image();
      const url = URL.createObjectURL(blob);
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 500;
      canvas.height = img.naturalHeight || 500;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            void navigator.clipboard?.write([new ClipboardItem({ "image/png": pngBlob })]);
            toast(t("menu.coverCopied", "Cover image copied"));
          }
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    } catch {
      void navigator.clipboard?.writeText(highResSrc);
      toast(t("menu.coverCopied", "Cover link copied"));
    }
  };

  const handleDownload = async () => {
    if (!highResSrc) return;
    try {
      const resp = await fetch(highResSrc);
      const blob = await resp.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const title = content.track?.title || "cover";
      const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_");
      a.download = `${safeTitle}_cover.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
      toast(t("menu.savedTo", { path: `${safeTitle}_cover.jpg` }));
    } catch {
      toast(t("common.error"));
    }
  };

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center dialog-backdrop p-4 sm:p-6",
        closing ? "backdrop-out" : "backdrop-in",
      )}
      onClick={handleClose}
    >
      <div
        className={cn(
          "relative flex max-w-lg w-full flex-col items-center rounded-2xl border border-white/10 dialog-surface p-5 shadow-2xl",
          closing ? "scale-95 opacity-0 transition-all duration-200" : "cover-enter",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top close button */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute right-3.5 top-3.5 z-10 grid h-8 w-8 place-items-center rounded-xl bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white transition-colors border border-white/10 cursor-pointer"
        >
          <X size={16} strokeWidth={2.2} />
        </button>

        {/* Cover image container */}
        <div className="relative aspect-square w-full max-h-[60vh] overflow-hidden rounded-xl bg-surface-2 border border-white/5 shadow-2xl grid place-items-center">
          <img
            src={highResSrc || content.src}
            alt={content.track?.title || "Track cover"}
            draggable={false}
            className="h-full w-full object-contain select-none"
          />
        </div>

        {/* Track info and controls */}
        <div className="mt-4 flex w-full items-center justify-between gap-3 min-w-0">
          <div className="min-w-0 flex-1">
            {content.track ? (
              <>
                <p className="truncate text-sm font-semibold text-text-1">{content.track.title}</p>
                <div className="mt-0.5 truncate text-xs text-text-3">
                  <ArtistLinks track={content.track} onNavigate={handleClose} className="truncate" />
                </div>
              </>
            ) : (
              <p className="truncate text-xs text-text-3">{t("player.nowPlaying")}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              title={t("menu.copyCover", "Copy cover image")}
              className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white border border-white/5 transition-colors cursor-pointer"
            >
              <Copy size={14} />
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title={t("menu.saveCover", "Save cover image")}
              className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white border border-white/5 transition-colors cursor-pointer"
            >
              <Download size={14} />
            </button>
            {content.track?.permalink && (
              <a
                href={content.track.permalink}
                target="_blank"
                rel="noreferrer"
                title={t("menu.share", "Open track link")}
                className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white border border-white/5 transition-colors cursor-pointer"
              >
                <ExternalLink size={14} />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
