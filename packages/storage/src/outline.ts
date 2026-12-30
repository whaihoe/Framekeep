import { z } from "zod";
import sharp from "sharp";
import type { DatabaseSync } from "node:sqlite";
import { decode, source, Problem } from "./render.ts";
export const point = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});
export const outline = z.array(point).min(3).max(150);
export function parseOutline(text: string) {
  try {
    return outline.parse(
      JSON.parse(
        text
          .trim()
          .replace(/^\x60{3}(json)?/, "")
          .replace(/\x60{3}$/, ""),
      ),
    );
  } catch {
    throw new Problem(
      "No usable outline. Try a clearer description or paint the mask.",
    );
  }
}
export async function polygonMask(
  db: DatabaseSync,
  id: string,
  points: z.infer<typeof outline>,
  outside: boolean,
) {
  const { width, height } = await decode(source(db, id).bytes);
  const coords = outline
    .parse(points)
    .map((p) => p.x * width + "," + p.y * height)
    .join(" ");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '"><rect width="100%" height="100%" fill="' +
    (outside ? "white" : "black") +
    '"/><polygon points="' +
    coords +
    '" fill="' +
    (outside ? "black" : "white") +
    '"/></svg>';
  const alpha = await sharp(Buffer.from(svg), { limitInputPixels: 16000000 })
    .greyscale()
    .threshold(128)
    .raw()
    .toBuffer();
  if (!alpha.includes(0) || !alpha.includes(255))
    throw new Problem("The outline must enclose part of the image.");
  return (
    await sharp({
      create: { width, height, channels: 3, background: "#08a37c" },
    })
      .joinChannel(alpha, { raw: { width, height, channels: 1 } })
      .png()
      .toBuffer()
  ).toString("base64");
}
