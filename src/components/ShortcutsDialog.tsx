import { Keyboard, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useShortcutsDialog } from "../lib/shortcutsDialog";

export function ShortcutsDialog() {
  const { t } = useTranslation();
  const { open, setOpen } = useShortcutsDialog();

  if (!open) return null;

  const shortcuts: { keys: string[]; description: string }[] = [
    { keys: ["Space"], description: t("shortcuts.playPause", "Play / Pause playback") },
    { keys: ["J"], description: t("shortcuts.prevTrack", "Previous track") },
    { keys: ["K"], description: t("shortcuts.nextTrack", "Next track") },
    { keys: ["←", "→"], description: t("shortcuts.seek", "Seek backward / forward 5s") },
    { keys: ["↑", "↓"], description: t("shortcuts.volume", "Volume up / down") },
    { keys: ["M"], description: t("shortcuts.mute", "Mute / Unmute audio") },
    { keys: ["L"], description: t("shortcuts.like", "Like / Unlike current track") },
    { keys: ["Q"], description: t("shortcuts.queue", "Open / Close playback queue") },
    { keys: ["Z"], description: t("shortcuts.zen", "Toggle Zen mode (fullscreen)") },
    { keys: ["/"], description: t("shortcuts.search", "Focus search") },
    { keys: ["?"], description: t("shortcuts.help", "Show keyboard shortcuts") },
    { keys: ["Esc"], description: t("shortcuts.close", "Close dialogs / exit Zen mode") },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center dialog-backdrop p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="relative flex w-full max-w-md flex-col rounded-2xl border border-white/10 dialog-surface p-6 shadow-2xl fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-surface-2 border border-white/10 text-white">
              <Keyboard size={20} className="text-accent" />
            </div>
            <div>
              <h2 className="font-syncopate text-sm font-bold uppercase tracking-wider text-text-1">
                {t("shortcuts.title", "KEYBOARD SHORTCUTS")}
              </h2>
              <p className="text-xs text-text-3">
                {t("shortcuts.subtitle", "Quick controls for playback and navigation")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-white transition-colors border border-white/10"
          >
            <X size={16} />
          </button>
        </div>

        {/* Shortcuts list */}
        <div className="grid grid-cols-1 divide-y divide-white/5 pt-3 max-h-[60vh] overflow-y-auto pr-1">
          {shortcuts.map((item, idx) => (
            <div key={idx} className="flex items-center justify-between py-2 text-xs">
              <span className="text-text-2">{item.description}</span>
              <div className="flex items-center gap-1 shrink-0">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="inline-flex min-w-6 items-center justify-center rounded-md border border-white/15 bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-1 shadow-sm"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
