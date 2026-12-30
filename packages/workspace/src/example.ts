import { graph } from "./graph.ts";
import { restore, type Frame } from "../../pixels/src/locks.ts";

export const revisions = graph.parse([
  { id: "dusk", title: "Apricot sky", parents: [] },
  { id: "blue", title: "Blue hour", parents: [] },
  { id: "mix", title: "Apricot over blue", parents: ["dusk", "blue"] },
]);

// Synthetic test artwork keeps the demo reproducible without a model key.
const width = 480,
  height = 288;
// Layered ridgelines and deterministic grain keep all three previews pixel-aligned.
function grain(x: number, y: number) {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return value - Math.floor(value) - 0.5;
}
const mountains = (x: number) =>
  150 +
  18 * Math.sin(x / 55) +
  12 * Math.sin(x / 18) +
  4 * Math.cos(x / 6) +
  grain(x, 0) * 4;
function landscape(colors: number[][]): Frame {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++) {
    const ridge = mountains(x);
    const near =
      214 + 29 * Math.cos(x / 55) + 10 * Math.cos(x / 17) + grain(x, 4) * 9;
    for (let y = 0; y < height; y++) {
      const radius = Math.hypot(x - 312, y - 88);
      const layer = y > near ? 3 : y > ridge ? 2 : radius < 44 ? 1 : 0;
      const haze =
        layer === 0
          ? Math.min(1, y / 190 + Math.max(0, 1 - radius / 132) * 0.55)
          : 0;
      const light = grain(x, y) * 19 + (layer === 2 ? (y - 160) * 0.48 : 0);
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++)
        rgba[i + c] =
          colors[layer][c] * (1 - haze) + colors[1][c] * haze + light;
      rgba[i + 3] = 255;
    }
  }
  return { width, height, rgba: new Uint8Array(rgba.buffer) };
}
const dusk = landscape([
  [226, 94, 76],
  [255, 237, 174],
  [189, 84, 68],
  [104, 47, 69],
]);
const blue = landscape([
  [53, 92, 152],
  [242, 246, 239],
  [55, 93, 132],
  [21, 43, 78],
]);
const sky = Uint8Array.from({ length: width * height }, (_, i) =>
  Math.floor(i / width) <= mountains(i % width) ? 255 : 0,
);
const mix = restore(blue, [{ source: dusk, keep: sky }]);
export const frames = { dusk, blue, mix };
