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
const mountains = (x: number) =>
  148 + 24 * Math.sin(x / 62) + 13 * Math.sin(x / 21);
function landscape(colors: number[][]): Frame {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const layer =
        y > 208 + 26 * Math.cos(x / 56)
          ? 3
          : y > mountains(x)
            ? 2
            : Math.hypot(x - 312, y - 88) < 49
              ? 1
              : 0;
      rgba.set([...colors[layer], 255], (y * width + x) * 4);
    }
  return { width, height, rgba };
}
const dusk = landscape([
  [251, 159, 115],
  [255, 237, 174],
  [189, 84, 68],
  [104, 47, 69],
]);
const blue = landscape([
  [154, 177, 202],
  [242, 246, 239],
  [55, 93, 132],
  [21, 43, 78],
]);
const sky = Uint8Array.from({ length: width * height }, (_, i) =>
  Math.floor(i / width) <= mountains(i % width) ? 255 : 0,
);
const mix = restore(blue, [{ source: dusk, keep: sky }]);
export const frames = { dusk, blue, mix };
