import { useEffect, useRef } from "react";
import { useConfig } from "../lib/config";
import { ensureAnalyser, usePlayer } from "../lib/player";

import { drawVisualizerFrame } from "../lib/visualizerRender";
export { barColor, hexToRgba, drawVisualizerFrame } from "../lib/visualizerRender";
export type { VisualizerRenderOptions } from "../lib/visualizerRender";

export function Visualizer({ zen = false }: { zen?: boolean }) {
  const isZenOpen = usePlayer((s) => s.zen);
  const enabled = useConfig((s) =>
    zen ? s.config.visualizerEnabled && s.config.visualizerInZen : s.config.visualizerEnabled,
  );
  const shouldRender = enabled && (zen || !isZenOpen);
  const style = useConfig((s) => s.config.visualizerStyle ?? "bars");
  const position = useConfig((s) => s.config.visualizerPosition ?? "bottom");
  const size = useConfig((s) => s.config.visualizerSize ?? 1.0);
  const color = useConfig((s) => s.config.visualizerColor ?? "accent");
  const accentColor = useConfig((s) => s.config.accentColor ?? "#e12d2d");
  const dynamicArtwork = useConfig((s) => (s.config.bgStyle ?? "default") === "dynamic");
  const neon = useConfig((s) => s.config.visualizerNeon !== false);
  const zenBlur = useConfig((s) => s.config.zenBlur ?? 0);
  const playing = usePlayer((s) => s.playing);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef(0);

  // Store frequently changed visual options in a ref so the rAF draw loop
  // continuously reads them without tearing down the canvas context or useEffect.
  const optionsRef = useRef({
    style,
    position,
    size,
    color,
    accentColor,
    neon,
    playing,
  });
  optionsRef.current = {
    style,
    position,
    size,
    color,
    accentColor,
    neon,
    playing,
  };

  useEffect(() => {
    if (!shouldRender) return;
    const analyser = ensureAnalyser();
    const canvas = canvasRef.current;
    if (!analyser || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const freqBins = new Uint8Array(analyser.frequencyBinCount);
    const timeBins = new Uint8Array(analyser.fftSize);

    const resize = () => {
      canvas.width = canvas.clientWidth * (Math.min(window.devicePixelRatio || 1, 2));
      canvas.height = canvas.clientHeight * (Math.min(window.devicePixelRatio || 1, 2));
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = (now: number) => {
      if (document.hidden) return;
      if (optionsRef.current.playing) rafRef.current = requestAnimationFrame(draw);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const opts = { ...optionsRef.current };
      if (dynamicArtwork) {
        opts.color = "accent";
        opts.accentColor = getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || accentColor;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (opts.playing) {
        analyser.getByteFrequencyData(freqBins);
        analyser.getByteTimeDomainData(timeBins);
      } else {
        freqBins.fill(0);
        timeBins.fill(128);
      }

      const timeSec = now / 1000;
      drawVisualizerFrame(ctx, w, h, dpr, freqBins, timeBins, opts, timeSec);
    };

    const visibility = () => { cancelAnimationFrame(rafRef.current); if (!document.hidden) rafRef.current = requestAnimationFrame(draw); };
    document.addEventListener("visibilitychange", visibility);
    rafRef.current = requestAnimationFrame(draw);

    return () => {
      document.removeEventListener("visibilitychange", visibility);
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("resize", resize);
    };
  }, [shouldRender, playing, style, position, size, color, accentColor, neon]);

  if (!shouldRender) return null;

  return (
    <canvas
      ref={canvasRef}
      style={{
        ...(zen && zenBlur > 0 ? { filter: `blur(${zenBlur}px)` } : {}),
        willChange: "transform",
        transform: "translateZ(0)",
        contain: "strict",
      }}
      className={
        zen
          ? "pointer-events-none absolute inset-0 z-0 h-full w-full"
          : "pointer-events-none fixed inset-0 z-0 h-full w-full"
      }
    />
  );
}
