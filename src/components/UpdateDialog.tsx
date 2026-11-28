import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Loader2, RefreshCw, X } from "lucide-react";
import { useUpdater } from "../lib/updater";

/** Sleek top banner notification that appears below TitleBar without interrupting playback. */
export function UpdateBanner() {
  const { t } = useTranslation();
  const update = useUpdater((s) => s.update);
  const bannerVisible = useUpdater((s) => s.bannerVisible);
  const openDialog = useUpdater((s) => s.openDialog);
  const dismissBanner = useUpdater((s) => s.dismissBanner);

  if (!bannerVisible || !update) return null;

  return (
    <div className="relative z-30 flex items-center justify-between gap-3 border-b border-white/10 glass-surface bg-surface-1/90 px-4 py-2 text-xs shadow-lg backdrop-blur-xl animate-in slide-in-from-top-2 duration-200">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent border border-accent/30">
          <RefreshCw size={13} className="animate-spin-slow" />
        </div>
        <p className="truncate text-text-1 font-medium">
          <span className="font-bold text-accent">{t("update.banner")}:</span>{" "}
          <span className="text-text-2">{update.commitMessage || update.filename}</span>
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={openDialog}
          className="relative flex h-7 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-bold text-white overflow-hidden transition-all active:scale-95 cursor-pointer hover:brightness-110"
          style={{
            background: "linear-gradient(to bottom, var(--color-accent), color-mix(in srgb, var(--color-accent) 70%, black))",
            borderColor: "color-mix(in srgb, var(--color-accent) 50%, white)",
            boxShadow: "0 0 10px color-mix(in srgb, var(--color-accent) 40%, transparent)",
          }}
        >
          <span className="pointer-events-none absolute inset-x-0 top-0 h-[35%] bg-gradient-to-b from-white/35 to-transparent rounded-t-lg" />
          <Download size={12} />
          <span>{t("update.updateNow", "Update")}</span>
        </button>
        <button
          type="button"
          onClick={dismissBanner}
          title="Dismiss"
          aria-label="Dismiss"
          className="grid h-7 w-7 place-items-center rounded-lg text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1 cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

/** Modal dialog with full update release notes and installation trigger. */
export function UpdateDialog() {
  const { t } = useTranslation();
  const update = useUpdater((s) => s.update);
  const dialogOpen = useUpdater((s) => s.dialogOpen);
  const closeDialog = useUpdater((s) => s.closeDialog);
  const applyUpdate = useUpdater((s) => s.applyUpdate);

  const [downloading, setDownloading] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!dialogOpen || !update) return null;

  const isApk = update.filename.endsWith(".apk");

  const handleApply = async () => {
    setDownloading(true);
    setError(null);
    try {
      await applyUpdate();
      setRestarting(true);
      if (isApk) {
        setTimeout(() => {
          closeDialog();
          setRestarting(false);
        }, 1500);
      }
    } catch (err) {
      setRestarting(false);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center dialog-backdrop p-4">
      <div className="relative w-full max-w-md rounded-2xl border border-white/10 dialog-surface p-6 shadow-2xl fade-in flex flex-col gap-4">
        {/* Close button */}
        <button
          onClick={closeDialog}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1 cursor-pointer"
        >
          <X size={18} />
        </button>

        {/* Title */}
        <div className="flex items-center gap-3">
          <div
            className="text-accent"
            style={{
              filter: "drop-shadow(0 0 10px color-mix(in srgb, var(--color-accent) 60%, transparent))",
            }}
          >
            <RefreshCw size={24} className="animate-spin-slow" />
          </div>
          <div className="min-w-0">
            <h3 className="font-syncopate uppercase tracking-wider text-sm font-bold text-text-1">
              {t("update.title")}
            </h3>
            <p className="text-xs text-text-2 truncate">{update.filename}</p>
          </div>
        </div>

        {/* Details card */}
        <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-4 border border-white/5 text-xs">
          <div className="flex items-center justify-between text-text-3">
            <span>{t("update.commit")}:</span>
            <span className="font-mono text-accent font-semibold">{update.commitId.slice(0, 7)}</span>
          </div>
          {update.commitMessage && (
            <p className="line-clamp-2 text-text-1 font-medium">{update.commitMessage}</p>
          )}
        </div>

        {error && <p className="text-xs text-accent-strong">{error}</p>}

        {/* Action button */}
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            onClick={closeDialog}
            disabled={downloading || restarting}
            className="h-9 rounded-xl px-4 text-xs font-medium text-text-3 transition-colors hover:bg-surface-2 hover:text-text-1 cursor-pointer"
          >
            {t("update.later")}
          </button>
          <button
            onClick={handleApply}
            disabled={downloading || restarting}
            className="relative flex h-9 items-center gap-2 rounded-xl border px-5 text-xs font-bold text-white overflow-hidden transition-all active:scale-95 disabled:opacity-50 cursor-pointer hover:brightness-110"
            style={{
              background: "linear-gradient(to bottom, var(--color-accent), color-mix(in srgb, var(--color-accent) 70%, black))",
              borderColor: "color-mix(in srgb, var(--color-accent) 45%, white)",
              boxShadow: "0 0 14px color-mix(in srgb, var(--color-accent) 45%, transparent)",
            }}
          >
            <span className="pointer-events-none absolute inset-x-0 top-0 h-[35%] bg-gradient-to-b from-white/35 to-transparent rounded-t-xl" />
            {downloading || restarting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>{restarting ? (isApk ? t("update.openingInstaller", "Opening Installer...") : "Restarting...") : "Downloading..."}</span>
              </>
            ) : (
              <>
                <Download size={14} />
                <span>{t("update.download")}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
