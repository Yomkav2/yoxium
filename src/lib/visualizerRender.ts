const PRESET_COLORS: Record<string, string> = {
  accent: "#e12d2d",
  ocean: "#38bdf8",
  sunset: "#fb923c",
  lime: "#a3e635",
  violet: "#a78bfa",
};

/** Resolves the visualizer stroke color for bar `i` of `total`. */
export function barColor(mode: string, i: number, total: number, time: number, accent = "#e12d2d"): string {
  if (mode === "rainbow") {
    const hue = (i / total) * 360 + time * 24;
    return `hsl(${hue % 360} 90% 65%)`;
  }
  if (mode === "accent") return accent;
  let hex = PRESET_COLORS[mode] ?? accent;
  if (mode.startsWith("custom:")) hex = mode.slice(7);
  return hex;
}

export function hexToRgba(hexOrHsl: string, alpha: number): string {
  if (hexOrHsl.startsWith("hsl")) {
    return hexOrHsl.replace(")", ` / ${alpha})`).replace("hsl", "hsl");
  }
  let h = hexOrHsl.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const num = parseInt(h, 16);
  if (isNaN(num)) return `rgba(225, 45, 45, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface VisualizerRenderOptions {
  style: "bars" | "pulse" | "circle";
  position: "bottom" | "top" | "left" | "right" | "edges";
  size: number;
  color: string;
  accentColor: string;
  neon: boolean;
}

/**
 * 1-to-1 unified visualizer rendering frame used across the main app, Zen mode,
 * and Mini Player.
 */
export function drawVisualizerFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  freqBins: Uint8Array | number[],
  timeBins: Uint8Array | number[],
  opts: VisualizerRenderOptions,
  timeSec: number,
) {
  // ── MODE 1: PULSE WAVE IN MIDDLE ────────────────────────────────
  if (opts.style === "pulse") {
    const cy = h / 2;
    const mainColor = barColor(opts.color, 0, 1, timeSec, opts.accentColor);

    // Calculate bass energy
    let bass = 0;
    for (let b = 0; b < 10; b++) bass += freqBins[b] ?? 0;
    bass /= 10 * 255;

    ctx.save();

    const samples = Math.min(128, timeBins.length);
    const step = w / (samples - 1);

    // 1. Primary outer neon glow wave
    ctx.beginPath();
    for (let i = 0; i < samples; i++) {
      const sampleIdx = Math.floor((i / samples) * timeBins.length);
      const raw = ((timeBins[sampleIdx] ?? 128) - 128) / 128; // -1 .. 1
      const amp = raw * (h * 0.22 * opts.size);
      const x = i * step;
      const y = cy + amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    if (opts.neon) {
      // Hardware-accelerated luminous outer halo
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(5, 7 * dpr * opts.size * (1 + bass * 0.4));
      ctx.strokeStyle = hexToRgba(mainColor, 0.22 + bass * 0.15);
      ctx.globalAlpha = 0.85;
      ctx.stroke();

      // Sharp glow stroke with a clamped, lightweight blur (eliminates heavy 2D Gaussian kernel)
      ctx.shadowBlur = Math.min(6, Math.round(5 * opts.size * (1 + bass * 0.5)));
      ctx.shadowColor = mainColor;
      ctx.lineWidth = Math.max(2.5, 3.5 * dpr * opts.size * (1 + bass * 0.3));
      ctx.strokeStyle = mainColor;
      ctx.globalAlpha = 0.9;
      ctx.stroke();

      // Crisp bright core
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1.2, 1.6 * dpr * opts.size);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
      ctx.globalAlpha = 0.9;
      ctx.stroke();
    } else {
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(2, 2.5 * dpr * opts.size);
      ctx.strokeStyle = mainColor;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
    }

    // 3. Mirrored softer secondary wave
    ctx.beginPath();
    for (let i = 0; i < samples; i++) {
      const sampleIdx = Math.floor((i / samples) * timeBins.length);
      const raw = ((timeBins[sampleIdx] ?? 128) - 128) / 128;
      const amp = -raw * (h * 0.16 * opts.size);
      const x = i * step;
      const y = cy + amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    if (opts.neon) {
      ctx.shadowBlur = Math.min(4, Math.round(4 * opts.size));
      ctx.shadowColor = mainColor;
      ctx.lineWidth = Math.max(2, 2.2 * dpr * opts.size);
      ctx.strokeStyle = mainColor;
      ctx.globalAlpha = 0.4;
    } else {
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1.5, 2 * dpr * opts.size);
      ctx.strokeStyle = mainColor;
      ctx.globalAlpha = 0.35;
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // ── MODE 2: PULSING CIRCLE IN MIDDLE ────────────────────────────
  if (opts.style === "circle") {
    const cx = w / 2;
    const cy = h / 2;

    // Calculate bass energy from lowest frequencies
    let bass = 0;
    for (let b = 0; b < 10; b++) bass += freqBins[b] ?? 0;
    bass /= 10 * 255;

    const baseR = Math.min(w, h) * 0.15 * opts.size;
    const currentR = baseR * (1 + bass * 0.42);
    const mainColor = barColor(opts.color, 0, 1, timeSec, opts.accentColor);

    ctx.save();

    // Inner glowing translucent circle
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, currentR);
    grad.addColorStop(0, hexToRgba(mainColor, 0.28 + bass * 0.35));
    grad.addColorStop(0.7, hexToRgba(mainColor, opts.neon ? 0.12 : 0.06));
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, currentR, 0, Math.PI * 2);
    ctx.fill();

    // Radiating 360-degree bars
    const barCount = Math.max(36, Math.round(64 * opts.size));
    const barW = Math.max(2 * dpr, (2 * Math.PI * currentR) / (barCount * 1.7));
    ctx.lineWidth = barW;
    ctx.lineCap = "round";

    for (let i = 0; i < barCount; i++) {
      const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
      const frac = i < barCount / 2 ? i / (barCount / 2) : (barCount - i) / (barCount / 2);
      const sampleIdx = Math.floor(Math.pow(frac, 1.4) * (freqBins.length * 0.65));
      const v = (freqBins[sampleIdx] ?? 0) / 255;
      const barLen = Math.max(3 * dpr, v * (baseR * 0.9) * (1 + bass * 0.3));

      const c = barColor(opts.color, i, barCount, timeSec, opts.accentColor);
      ctx.strokeStyle = c;
      if (opts.neon && v >= 0.04) {
        ctx.shadowBlur = Math.min(4, Math.round(3 * opts.size * v));
        ctx.shadowColor = c;
      } else {
        ctx.shadowBlur = 0;
      }

      const x1 = cx + Math.cos(angle) * currentR;
      const y1 = cy + Math.sin(angle) * currentR;
      const x2 = cx + Math.cos(angle) * (currentR + barLen);
      const y2 = cy + Math.sin(angle) * (currentR + barLen);

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Perimeter glowing circle
    ctx.beginPath();
    ctx.arc(cx, cy, currentR, 0, Math.PI * 2);
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 2 * dpr;
    if (opts.neon) {
      ctx.shadowBlur = Math.min(6, Math.round(6 * opts.size));
      ctx.shadowColor = mainColor;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 0.85;
    ctx.stroke();

    ctx.restore();
    return;
  }

  // ── MODE 3: BARS (WINDOW EDGES OR FULL PERIMETER) ───────────────
  ctx.save();

  if (opts.position === "edges") {
    // ── 3A: FULL PERIMETER (EDGES) ────────────────────────────────
    // Columns start from the borders of the application window and shoot inward.
    const horizCount = Math.min(Math.max(16, Math.round(48 * opts.size)), Math.max(1, Math.floor(w / 3)));
    const vertCount = Math.min(Math.max(10, Math.round(28 * opts.size)), Math.max(1, Math.floor(h / 3)));

    const hGap = Math.max(1, (w / horizCount) * 0.2);
    const hBarW = Math.max(1.5, w / horizCount - hGap);

    const vGap = Math.max(1, (h / vertCount) * 0.2);
    const vBarH = Math.max(1.5, h / vertCount - vGap);

    // Adjacent edges own disjoint triangles; bars and glow cannot stack in corners.
    const clipEdge = (x1: number, y1: number, x2: number, y2: number) => {
      ctx.save(); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.lineTo(w / 2, h / 2); ctx.closePath(); ctx.clip();
    };
    clipEdge(0, h, w, h);
    // Bottom Edge: starts at y=h, grows upward
    for (let i = 0; i < horizCount; i++) {
      const frac = i / horizCount;
      const idx = Math.floor(Math.pow(frac, 1.5) * (freqBins.length * 0.75));
      const v = (freqBins[idx] ?? 0) / 255;
      const c = barColor(opts.color, i, horizCount, timeSec, opts.accentColor);
      const barH = Math.max(2 * dpr, v * (h * Math.min(0.28 * opts.size, 0.45)));
      const x = i * (hBarW + hGap);
      const y = h - barH;

      ctx.fillStyle = c;
      if (opts.neon && v >= 0.04) {
        ctx.shadowBlur = Math.min(4, Math.round(3 * opts.size * v));
        ctx.shadowColor = c;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 0.15 + v * 0.6;
      ctx.fillRect(x, y, hBarW, barH);
    }

    ctx.restore();
    clipEdge(0, 0, w, 0);
    // Top Edge: starts at y=0, grows downward
    for (let i = 0; i < horizCount; i++) {
      const frac = (horizCount - 1 - i) / horizCount;
      const idx = Math.floor(Math.pow(frac, 1.5) * (freqBins.length * 0.75));
      const v = (freqBins[idx] ?? 0) / 255;
      const c = barColor(opts.color, i, horizCount, timeSec, opts.accentColor);
      const barH = Math.max(2 * dpr, v * (h * Math.min(0.28 * opts.size, 0.45)));
      const x = i * (hBarW + hGap);

      ctx.fillStyle = c;
      if (opts.neon && v >= 0.04) {
        ctx.shadowBlur = Math.min(4, Math.round(3 * opts.size * v));
        ctx.shadowColor = c;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 0.15 + v * 0.6;
      ctx.fillRect(x, 0, hBarW, barH);
    }

    ctx.restore();
    clipEdge(0, 0, 0, h);
    // Left Edge: starts at x=0, grows rightward
    for (let i = 0; i < vertCount; i++) {
      const frac = i / vertCount;
      const idx = Math.floor(Math.pow(frac, 1.5) * (freqBins.length * 0.75));
      const v = (freqBins[idx] ?? 0) / 255;
      const c = barColor(opts.color, i, vertCount, timeSec, opts.accentColor);
      const barW = Math.max(2 * dpr, v * (w * Math.min(0.28 * opts.size, 0.45)));
      const y = i * (vBarH + vGap);

      ctx.fillStyle = c;
      if (opts.neon && v >= 0.04) {
        ctx.shadowBlur = Math.min(4, Math.round(3 * opts.size * v));
        ctx.shadowColor = c;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 0.15 + v * 0.6;
      ctx.fillRect(0, y, barW, vBarH);
    }

    ctx.restore();
    clipEdge(w, 0, w, h);
    // Right Edge: starts at x=w, grows leftward
    for (let i = 0; i < vertCount; i++) {
      const frac = (vertCount - 1 - i) / vertCount;
      const idx = Math.floor(Math.pow(frac, 1.5) * (freqBins.length * 0.75));
      const v = (freqBins[idx] ?? 0) / 255;
      const c = barColor(opts.color, i, vertCount, timeSec, opts.accentColor);
      const barW = Math.max(2 * dpr, v * (w * Math.min(0.28 * opts.size, 0.45)));
      const y = i * (vBarH + vGap);

      ctx.fillStyle = c;
      if (opts.neon && v >= 0.04) {
        ctx.shadowBlur = Math.min(4, Math.round(3 * opts.size * v));
        ctx.shadowColor = c;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 0.15 + v * 0.6;
      ctx.fillRect(w - barW, y, barW, vBarH);
    }
    ctx.restore();
  } else {
    // ── 3B: SINGLE EDGE (BOTTOM, TOP, LEFT, RIGHT) ─────────────────
    const edgeLength = opts.position === "left" || opts.position === "right" ? h : w;
    const count = Math.min(Math.max(16, Math.round(64 * opts.size)), Math.max(1, Math.floor(edgeLength / 2)));
    const gap = Math.max(1, (edgeLength / count) * 0.25);
    const barW = Math.max(1, edgeLength / count - gap);

    for (let i = 0; i < count; i++) {
      const frac = i / count;
      const idx = Math.floor(Math.pow(frac, 1.6) * (freqBins.length * 0.8));
      const v = (freqBins[idx] ?? 0) / 255;
      const c = barColor(opts.color, i, count, timeSec, opts.accentColor);

      ctx.fillStyle = c;
      if (opts.neon && v >= 0.04) {
        ctx.shadowBlur = Math.min(4, Math.round(3 * opts.size * v));
        ctx.shadowColor = c;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 0.12 + v * 0.6;

      if (opts.position === "left" || opts.position === "right") {
        const bw = Math.max(2 * dpr, v * w * 0.95);
        const bx = opts.position === "left" ? 0 : w - bw;
        const yy = i * (barW + gap);
        ctx.fillRect(bx, yy, bw, barW);
      } else {
        const barH = Math.max(2 * dpr, v * h * 0.95);
        const x = i * (barW + gap);
        const y = opts.position === "top" ? 0 : h - barH;
        ctx.fillRect(x, y, barW, barH);
      }
    }
  }

  ctx.restore();
}

/** Background visualizer driven by the WebAudio analyser.
 * Supports:
 * - "bars": equalizer bars anchored along window edge (bottom, top, left, right, or edges)
 * - "pulse": glowing waveform wave through center
 * - "circle": pulsating reactive circle in center
 */
