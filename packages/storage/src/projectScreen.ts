import sharp from "sharp";
import { homography, geometry, type Screen } from "../../pixels/src/screen.ts";
import type { Frame } from "../../pixels/src/locks.ts";
import { Problem } from "./problem.ts";

// Invert the square-to-glass homography at each destination sample.
// Inverse sampling leaves no gaps even when the far edge is foreshortened.
export async function projectScreen(
  base: Frame,
  source: Frame,
  screen: Screen,
) {
  const { width, height } = base;
  const { points, w, h, valid, ratio } = geometry(screen, width, height);
  if (!valid || w < 1 || h < 1)
    throw new Problem(
      "Arrange the four corners clockwise, starting at the top left.",
    );
  const { A, B, C, D, g, k, a } = homography(points);
  const scale = source.width / source.height / ratio;
  let sx = 1,
    sy = 1;
  if (screen.fit !== "stretch") {
    const wide = scale > 1;
    if ((screen.fit === "contain") === wide) sy = scale;
    else sx = 1 / scale;
  }
  const reduction = Math.min(
    1,
    (2 * w) / (sx * source.width),
    (2 * h) / (sy * source.height),
  );
  const sw = Math.max(1, Math.round(source.width * reduction)),
    sh = Math.max(1, Math.round(source.height * reduction));
  const pixels =
    reduction === 1
      ? source.rgba
      : await sharp(source.rgba, {
          raw: { width: source.width, height: source.height, channels: 4 },
        })
          .resize(sw, sh, { fit: "fill" })
          .raw()
          .toBuffer();
  const out = Buffer.from(base.rgba);
  const left = Math.floor(Math.min(...points.map((p) => p.x))),
    right = Math.ceil(Math.max(...points.map((p) => p.x)));
  const top = Math.floor(Math.min(...points.map((p) => p.y))),
    bottom = Math.ceil(Math.max(...points.map((p) => p.y)));
  const radius = (Math.min(w, h) * (screen.radius ?? 0)) / 100;
  const sum = new Float64Array(4);
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      sum.fill(0);
      for (let sample = 0; sample < 4; sample++) {
        const X = x + 0.25 + (sample % 2) * 0.5 - a.x,
          Y = y + 0.25 + (sample >> 1) * 0.5 - a.y;
        const divisor = (A - X * g) * (D - Y * k) - (B - X * k) * (C - Y * g);
        if (!divisor) continue;
        const u = (D * X - B * Y) / divisor,
          v = (A * Y - C * X) / divisor;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        if (radius) {
          const dx = Math.max(0, radius - w * Math.min(u, 1 - u)),
            dy = Math.max(0, radius - h * Math.min(v, 1 - v));
          if (dx * dx + dy * dy > radius * radius) continue;
        }
        const tx = (u - 0.5) * sx + 0.5,
          ty = (v - 0.5) * sy + 0.5;
        if (tx < 0 || tx > 1 || ty < 0 || ty > 1) continue;
        const fx = Math.max(0, Math.min(sw - 1, tx * sw - 0.5)),
          fy = Math.max(0, Math.min(sh - 1, ty * sh - 0.5));
        const x0 = Math.floor(fx),
          y0 = Math.floor(fy);
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) {
            const at =
              (Math.min(y0 + j, sh - 1) * sw + Math.min(x0 + i, sw - 1)) * 4;
            const alpha =
              ((i ? fx - x0 : 1 - fx + x0) *
                (j ? fy - y0 : 1 - fy + y0) *
                pixels[at + 3]) /
              1020;
            for (let n = 0; n < 3; n++) sum[n] += pixels[at + n] * alpha;
            sum[3] += alpha;
          }
      }
      if (!sum[3]) continue;
      const at = (y * width + x) * 4;
      const background = ((1 - sum[3]) * out[at + 3]) / 255;
      for (let n = 0; n < 3; n++)
        out[at + n] = Math.round(
          (sum[n] + background * out[at + n]) / (sum[3] + background),
        );
      out[at + 3] = Math.round(255 * (sum[3] + background));
    }
  return out;
}
