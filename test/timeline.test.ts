import { describe, expect, test } from "bun:test";
import * as timeline from "../src/timeline.js";

const frames = ["a", "b", "c"];
const all = (theme: string) => ({
  liquid: timeline.liquidKeyframes(theme, frames),
  solid: timeline.solidKeyframes(theme, frames),
  surface: timeline.surfaceKeyframes(theme),
  cover: timeline.coverKeyframes(),
  face: timeline.faceKeyframes(theme),
  level: timeline.levelKeyframes(theme, frames),
  rim: timeline.rimKeyframes(theme),
  glint: timeline.glintKeyframes(theme),
});

describe.each(["dark", "light"])("going %s", (theme) => {
  for (const [name, keyframes] of Object.entries(all(theme))) {
    test(`${name} runs from start to end in order, which animating it requires`, () => {
      const offsets = keyframes.map((keyframe) => keyframe.offset);
      expect(offsets[0]).toBe(0);
      expect(offsets.at(-1)).toBe(1);
      expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    });
  }
  test("solid colour is opaque when the page changes under it", () => {
    const at = timeline.coveredAt(theme) / timeline.TOTAL_MS;
    const before = timeline.solidKeyframes(theme, frames).filter((k: any) => k.opacity !== undefined && k.offset <= at + 1e-9).at(-1) as any;
    expect(before.opacity).toBe(1);
  });
});
