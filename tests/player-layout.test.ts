import { expect, test } from "bun:test";
import { playerPoint } from "../src/lib/playerLayout";
test("floating player remains inside the usable viewport after resize or invalid saved coordinates", () => {
  for (const [width, height] of [
    [1280, 840],
    [960, 620],
    [360, 640],
  ])
    for (const [x, y] of [
      [0.5, 0.8],
      [-100, 100],
      [NaN, Infinity],
    ]) {
      const panel = Math.min(360, width - 16),
        point = playerPoint(x, y, width, height, panel);
      expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
      expect(point.x).toBeGreaterThanOrEqual(8);
      expect(point.x + panel).toBeLessThanOrEqual(width - 8);
      expect(point.y).toBeGreaterThanOrEqual(48);
      expect(point.y + 200).toBeLessThanOrEqual(height);
    }
});
