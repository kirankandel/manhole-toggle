import { expect, test } from "bun:test";

test("the built file can be imported on a server, where there's no page", async () => {
  expect("document" in globalThis).toBe(false);
  const { ManholeToggle } = await import("../dist/manhole-toggle.js");
  expect(ManholeToggle).toBeFunction();
});
