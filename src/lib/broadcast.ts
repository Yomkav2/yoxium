import type { BgStyle, Track } from "./types";

export type MiniPlayerAction =
  | "toggle"
  | "next"
  | "prev"
  | "dislike"
  | "toggleLike"
  | "seek"
  | "cycleLoop"
  | "setVolume"
  | "toggleMute";

export type MiniPlayerSyncMessage =
  | {
      type: "STATE_SYNC";
      track: Track | null;
      playing: boolean;
      loading: boolean;
      position: number;
      duration: number;
      liked: boolean;
      volume: number;
      muted: boolean;
      loop: "off" | "all" | "one";
      frequencies?: number[];
      waveform?: number[];
      visualizerStyle?: "bars" | "pulse" | "circle";
      visualizerPosition?: "bottom" | "top" | "left" | "right" | "edges";
      visualizerSize?: number;
      visualizerColor?: string;
      visualizerNeon?: boolean;
      miniPlayerRepeat?: boolean;
      accentColor?: string;
      bgStyle?: BgStyle;
      dynamicBlur?: number;
      dynamicOpacity?: number;
      glassOpacity?: number;
      glassBlur?: number;
      glassBlurScene?: boolean;
    }
  | {
      type: "ACTION";
      action: MiniPlayerAction;
      value?: number;
    }
  | {
      type: "REQUEST_STATE";
    };

let channel: BroadcastChannel | null = null;

export function getSyncChannel(): BroadcastChannel {
  if (!channel) {
    channel = new BroadcastChannel("yoxium-player-sync");
  }
  return channel;
}
