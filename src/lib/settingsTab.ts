import { create } from "zustand";
import { AudioWaveform, House, Info, KeyRound, Link2, Palette, Settings2, Sparkles } from "lucide-react";

export const SETTINGS_CATEGORIES = [
  { id: "general", labelKey: "settings.categories.general", icon: Settings2 },
  { id: "services", labelKey: "settings.categories.services", icon: KeyRound },
  { id: "playback", labelKey: "settings.categories.playback", icon: AudioWaveform },
  { id: "style", labelKey: "settings.categories.style", icon: Palette },
  { id: "effects", labelKey: "settings.categories.effects", icon: Sparkles },
  { id: "library", labelKey: "settings.categories.library", icon: House },
  { id: "integrations", labelKey: "settings.categories.integrations", icon: Link2 },
  { id: "about", labelKey: "settings.tabAbout", icon: Info },
] as const;
export type SettingsTab = typeof SETTINGS_CATEGORIES[number]["id"];

interface SettingsTabStore {
  activeTab: SettingsTab;
  setActiveTab: (tab: SettingsTab) => void;
}

export const useSettingsTab = create<SettingsTabStore>((set) => ({
  activeTab: "general",
  setActiveTab: (activeTab) => set({ activeTab }),
}));
