/** Keep the expanded island inside the usable viewport, including after resize. */
export function playerPoint(
  x: number,
  y: number,
  width: number,
  height: number,
  panelWidth: number,
) {
  const finite = (n: number, fallback: number) =>
    Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
  return {
    x: Math.max(
      8,
      Math.min(
        Math.max(8, width - panelWidth - 8),
        finite(x, 0.5) * Math.max(1, width - panelWidth),
      ),
    ),
    y: Math.max(
      48,
      Math.min(
        Math.max(48, height - 200),
        finite(y, 0.78) * Math.max(1, height - 200),
      ),
    ),
  };
}
