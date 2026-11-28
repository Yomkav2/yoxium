import type { AnimationPreset, AnimationEasing, AppConfig } from "./types";

export interface EffectiveAnimation {
  preset: AnimationPreset;
  durationMs: number;
  easing: string;
  cssDuration: string;
}

export function getAnimationParams(
  config?: Partial<Pick<AppConfig, "animationPreset" | "customAnimationDuration" | "customAnimationEasing">>,
): EffectiveAnimation {
  const preset = config?.animationPreset ?? "smooth";

  if (preset === "none") {
    return {
      preset: "none",
      durationMs: 0,
      easing: "linear",
      cssDuration: "0ms",
    };
  }

  if (preset === "fast") {
    return {
      preset: "fast",
      durationMs: 130,
      easing: "cubic-bezier(0.2, 0, 0, 1)",
      cssDuration: "130ms",
    };
  }

  if (preset === "spring") {
    return {
      preset: "spring",
      durationMs: 320,
      easing: "cubic-bezier(0.34, 1.35, 0.64, 1)",
      cssDuration: "320ms",
    };
  }

  if (preset === "custom") {
    const duration = Math.max(0, Math.min(1000, config?.customAnimationDuration ?? 240));
    const easingKey: AnimationEasing = config?.customAnimationEasing ?? "smooth";

    let easing = "cubic-bezier(0.16, 1, 0.3, 1)";
    if (easingKey === "snappy") {
      easing = "cubic-bezier(0.4, 0, 0.2, 1)";
    } else if (easingKey === "spring") {
      easing = "cubic-bezier(0.34, 1.35, 0.64, 1)";
    } else if (easingKey === "linear") {
      easing = "linear";
    }

    return {
      preset: "custom",
      durationMs: duration,
      easing,
      cssDuration: `${duration}ms`,
    };
  }

  // Default: "smooth"
  return {
    preset: "smooth",
    durationMs: 240,
    easing: "cubic-bezier(0.16, 1, 0.3, 1)",
    cssDuration: "240ms",
  };
}

export function applyAnimationSettings(
  config?: Partial<Pick<AppConfig, "animationPreset" | "customAnimationDuration" | "customAnimationEasing">>,
) {
  if (typeof document === "undefined") return;
  const params = getAnimationParams(config);
  const root = document.documentElement;

  root.style.setProperty("--anim-duration", params.cssDuration);
  root.style.setProperty("--anim-easing", params.easing);
  root.setAttribute("data-animation", params.preset);
  root.setAttribute("data-animation-active", params.durationMs > 0 ? "true" : "false");
}
