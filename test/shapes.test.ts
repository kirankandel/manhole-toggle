import { describe, expect, test } from "bun:test";
import { floodFrames, sinkFrames } from "../src/shapes.js";

// A fixed sequence, so a failure can be repeated.
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pointsOf = (path: string) => [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
const far = (path: string, x: number, y: number) => pointsOf(path).map((point) => Math.hypot(point.x - x, point.y - y));

function contains(polygon: { x: number; y: number }[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

describe("the flood", () => {
  test("starts as the edge of the hole", () => {
    for (const distance of far(floodFrames({ x: 200, y: 50, rim: 21, width: 390, height: 800, random: seeded(1) })[0]!, 200, 50)) expect(distance).toBeCloseTo(21, 0);
  });
  test("ends covering every corner, wherever the switch is", () => {
    for (let seed = 1; seed <= 50; seed++)
      for (const [x, y] of [[1300, 40], [720, 450], [20, 880]] as const) {
        const last = pointsOf(floodFrames({ x, y, rim: 21, width: 1440, height: 900, random: seeded(seed) }).at(-1)!);
        for (const [cx, cy] of [[1, 1], [1439, 1], [1, 899], [1439, 899]] as const) expect(contains(last, cx, cy)).toBe(true);
      }
  });
});

describe("the sinking", () => {
  for (const bold of [false, true]) {
    test(`fills the hole, grips the rim halfway, then is gone (${bold ? "bold" : "fine"})`, () => {
      for (let seed = 1; seed <= 50; seed++) {
        const frames = sinkFrames({ bold, random: seeded(seed) });
        expect(Math.min(...far(frames[0]!, 22, 22))).toBeGreaterThanOrEqual(22);
        expect(Math.max(...far(frames[10]!, 22, 22))).toBeGreaterThan(20);
        expect(Math.max(...far(frames.at(-1)!, 22, 27))).toBeLessThan(0.5);
      }
    });
  }
});

test("every frame of a set has the same number of points, so the browser can animate between them", () => {
  for (const frames of [floodFrames({ x: 5, y: 5, rim: 21, width: 300, height: 300 }), sinkFrames(), sinkFrames({ bold: true })])
    expect(new Set(frames.map((path) => pointsOf(path).length)).size).toBe(1);
});
