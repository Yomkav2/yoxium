import { expect, test } from "bun:test";
import { menuPosition } from "../src/lib/menuPosition";
test("bottom player menus use measured height and stay above their anchor", () => {
  const pos = menuPosition(120, 700, 240, 440, 1280, 800, 730);
  expect(pos.y + 440).toBeLessThanOrEqual(722);
  expect(menuPosition(1260, 790, 240, 440, 1280, 800)).toEqual({ x: 1032, y: 350 });
});
test("menus clamp to both viewport edges after submenu size changes", () => {
  expect(menuPosition(-10, -10, 240, 170, 320, 400)).toEqual({ x: 8, y: 8 });
  const pos = menuPosition(300, 350, 240, 384, 320, 400);
  expect(pos.x + 240).toBeLessThanOrEqual(312); expect(pos.y + 384).toBeLessThanOrEqual(392);
});
