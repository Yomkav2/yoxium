import type { ReactNode } from "react";
import { useConfig } from "../lib/config";

/** One filtered scene behind all Glass surfaces; UI never enters this layer. */
export function GlassScene({ children }: { children: ReactNode }) {
  const glass = useConfig((s) => s.config.bgStyle === "glass");
  const blurScene = useConfig((s) => s.config.glassBlurScene === true);
  return glass ? <div aria-hidden className="glass-scene" data-blur-scene={blurScene}>{children}</div> : <>{children}</>;
}
