import { test } from "node:test";
import assert from "node:assert/strict";
import { register, feather } from "../packages/storage/src/align.ts";
test("Find a shifted background and soften only editable pixels", () => {
  const rgba = Buffer.from(
    Array.from(
      { length: 32 * 32 * 4 },
      (_, i) => (i * 17 + Math.floor(i / 128) * 53) % 251,
    ),
  );
  const moved = Buffer.alloc(rgba.length);
  moved.set(rgba.subarray(0, -8), 8);
  const keep = Buffer.alloc(1024, 255);
  keep.fill(0, 500, 504);
  const base = { width: 32, height: 32, rgba };
  assert.deepEqual(register(base, moved, keep), rgba);
  const pixels = Buffer.alloc(rgba.length);
  feather(base, pixels, keep, 2, Buffer.alloc(1024).fill(255, 503, 504));
  assert.equal(pixels[500 * 4], Math.round((rgba[500 * 4] * 2) / 3));
  assert.equal(pixels[503 * 4], 0);
  assert.equal(pixels[499 * 4], 0);
});
