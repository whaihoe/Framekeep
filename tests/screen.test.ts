import { test } from "node:test";
import assert from "node:assert/strict";
import { projectScreen } from "../packages/storage/src/projectScreen.ts";
import { screenSchema } from "../packages/storage/src/render.ts";
import type { Frame } from "../packages/pixels/src/locks.ts";
import type { Screen } from "../packages/pixels/src/screen.ts";
function solid(width: number, height: number, red: number): Frame {
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = red;
    rgba[i + 3] = 255;
  }
  return { width, height, rgba };
}
const scene = solid(100, 100, 40);
const shot = solid(80, 40, 210);
const screen: Screen = {
  corners: [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ],
  fit: "contain",
};
const pixel = (img: Buffer, x: number, y: number) => img[4 * (100 * y + x)];
test("screenshot fit preserves proportions or fills the glass without changing the surrounding scene", async () => {
  const result = await projectScreen(scene, shot, screen);
  assert.equal(pixel(result, 50, 20), 40);
  assert.equal(pixel(result, 50, 40), 210);
  const crop = await projectScreen(scene, shot, { ...screen, fit: "cover" });
  assert.equal(pixel(crop, 50, 20), 210);
  assert.equal(pixel(crop, 9, 50), 40);
  assert.equal(pixel(crop, 90, 50), 40);
  assert.equal(scene.rgba[4 * 5050], 40);
});
test("perspective maps all four quadrants clockwise and preserves transparency", async () => {
  const source = solid(40, 40, 0);
  for (let i = 0; i < 1600; i++)
    source.rgba[4 * i] = 50 + (i % 40 >= 20 ? 60 : 0) + (i >= 800 ? 120 : 0);
  const corners = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.25 },
    { x: 0.8, y: 0.75 },
    { x: 0.2, y: 0.95 },
  ];
  const mapped = await projectScreen(scene, source, {
    corners,
    fit: "stretch",
  });
  assert.deepEqual(
    [
      [20, 20],
      [82, 30],
      [73, 70],
      [25, 80],
      [80, 15],
    ].map(([x, y]) => pixel(mapped, x, y)),
    [50, 110, 230, 170, 40],
  );
  source.rgba.fill(0);
  assert.deepEqual(await projectScreen(scene, source, screen), scene.rgba);
});
test("reject crossed and out of bounds corners", async () => {
  const [a, b, c, d] = screen.corners;
  await assert.rejects(
    projectScreen(scene, shot, { ...screen, corners: [a, c, b, d] }),
    /clockwise/,
  );
  assert.throws(() =>
    screenSchema.parse({ ...screen, corners: [a, b, c, { x: -1, y: 1 }] }),
  );
});

test("Round the glass without covering the bezel", async () => {
  const rounded = await projectScreen(scene, shot, {
    ...screen,
    fit: "cover",
    radius: 20,
  });
  assert.equal(pixel(rounded, 11, 11), 40);
  assert.equal(pixel(rounded, 50, 11), 210);
  assert.throws(() => screenSchema.parse({ ...screen, radius: 51 }));
});
