import type { Frame } from "../../pixels/src/locks.ts";

// Estimate translation from the protected background, ignoring the new subject.
export function register(base: Frame, pixels: Uint8Array, keep: Uint8Array) {
  const { width: w, height: h } = base;
  const step = Math.max(1, Math.ceil(Math.max(w, h) / 96));
  const radius = Math.min(step * 5, Math.floor(Math.min(w, h) / 8));
  const samples: number[] = [];
  for (let y = radius; y < h - radius; y += step)
    for (let x = radius; x < w - radius; x += step) {
      const i = y * w + x;
      if (keep[i]) samples.push(i * 4);
    }
  if (samples.length < 32) return pixels;
  function cost(offset: number) {
    let error = 0;
    for (const i of samples)
      for (let c = i; c < i + 3; c++)
        error += Math.abs(base.rgba[c] - pixels[c + offset]);
    return error;
  }
  let dx = 0,
    dy = 0,
    best = cost(0);
  const original = best;
  for (let stride = step; stride; stride = Math.floor(stride / 2)) {
    const x0 = dx,
      y0 = dy,
      range = stride === step ? radius : stride * 2;
    for (let y = y0 - range; y <= y0 + range; y += stride)
      for (let x = x0 - range; x <= x0 + range; x += stride) {
        if (Math.abs(x) > radius || Math.abs(y) > radius) continue;
        const score = cost(4 * (y * w + x));
        if (score < best) {
          best = score;
          dx = x;
          dy = y;
        }
      }
  }
  if (best >= original * 0.95) return pixels;
  const out = Buffer.from(base.rgba);
  for (let y = Math.max(0, -dy); y < h - Math.max(0, dy); y++) {
    const start = y * w + Math.max(0, -dx);
    const from = (start + dy * w + dx) * 4;
    out.set(pixels.subarray(from, from + (w - Math.abs(dx)) * 4), start * 4);
  }
  return out;
}

export function feather(
  base: Frame,
  pixels: Uint8Array,
  keep: Uint8Array,
  size: number,
  second?: Uint8Array,
) {
  const d = new Uint8Array(keep.length),
    w = base.width;
  for (let i = 0; i < d.length; i++)
    if (!keep[i])
      d[i] =
        Math.min(size, i % w ? d[i - 1] : size, i >= w ? d[i - w] : size) + 1;
  for (let i = d.length - 1; i >= 0; i--) {
    if (keep[i]) continue;
    d[i] = Math.min(
      d[i],
      1 + ((i + 1) % w ? d[i + 1] : size),
      1 + (d[i + w] ?? size),
    );
    if (second?.[i] || d[i] > size) continue;
    const t = d[i] / (size + 1);
    for (let c = 4 * i; c < 4 * i + 4; c++)
      pixels[c] = Math.round(base.rgba[c] * (1 - t) + pixels[c] * t);
  }
}
