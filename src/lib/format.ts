export function fmtTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function cn(
  ...parts: Array<string | false | null | undefined>
): string {
  return parts.filter(Boolean).join(" ");
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function formatReleaseDate(d?: string | null): string {
  if (!d) return "";
  const trimmed = d.trim();
  if (/^\d{4}$/.test(trimmed)) return trimmed;
  try {
    const dt = new Date(trimmed);
    if (!isNaN(dt.getTime())) {
      const day = dt.getDate().toString().padStart(2, "0");
      const mon = (dt.getMonth() + 1).toString().padStart(2, "0");
      const yr = dt.getFullYear();
      return `${day}.${mon}.${yr}`;
    }
  } catch {}
  return trimmed;
}
