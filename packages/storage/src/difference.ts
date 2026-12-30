import type { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import { Problem, source, decode } from "./render.ts";
export async function difference(db: DatabaseSync, id: string, other: string) {
  const a = await decode(source(db, id).bytes),
    b = await decode(source(db, other).bytes);
  if (a.width !== b.width || a.height !== b.height)
    throw new Problem(
      "Pixel comparison needs matching dimensions. Compare visually instead.",
    );
  const { width, height } = a;
  const pixels = Buffer.alloc(width * height * 4);
  let changed = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (
      a.rgba[i] !== b.rgba[i] ||
      a.rgba[i + 1] !== b.rgba[i + 1] ||
      a.rgba[i + 2] !== b.rgba[i + 2] ||
      a.rgba[i + 3] !== b.rgba[i + 3]
    ) {
      pixels[i] = 255;
      pixels[i + 1] = 83;
      pixels[i + 2] = 77;
      changed++;
    } else
      pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.round(a.rgba[i + 1] / 3);
    pixels[i + 3] = 255;
  }
  return {
    changed,
    bytes: await sharp(pixels, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer(),
  };
}
