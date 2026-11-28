export function menuPosition(x: number, y: number, width: number, height: number, viewportWidth: number, viewportHeight: number, aboveY: number | null = null) {
  const gap = 8;
  const top = aboveY !== null ? aboveY - height - gap : y + height + gap <= viewportHeight ? y : y - height;
  return {
    x: Math.max(gap, Math.min(x, viewportWidth - width - gap)),
    y: Math.max(gap, Math.min(top, viewportHeight - height - gap)),
  };
}
