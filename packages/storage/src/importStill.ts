import type { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import {
  decodePng,
  existingImage,
  insertRevision,
  InvalidImage,
  maxBytes,
} from "./project.ts";

export async function importStill(
  db: DatabaseSync,
  title: string,
  bytes: Buffer,
  mime: string,
  reuse = false,
) {
  if (!bytes.length || bytes.length > maxBytes) throw new InvalidImage();
  let png = bytes;
  try {
    if (mime !== "image/png") {
      const input = sharp(bytes, {
        animated: true,
        limitInputPixels: 16000000,
        failOn: "warning",
      });
      const meta = await input.metadata();
      if (
        (meta.format !== "jpeg" && meta.format !== "webp") ||
        mime !== "image/" + meta.format ||
        (meta.pages ?? 1) !== 1
      )
        throw new InvalidImage();
      png = await input.autoOrient().toColourspace("srgb").png().toBuffer();
    }
  } catch {
    throw new InvalidImage();
  }
  const decoded = await decodePng(png).catch(() => {
    throw new InvalidImage();
  });
  const previous = reuse ? existingImage(db, png) : undefined;
  return (
    previous ??
    insertRevision(db, title, png, decoded, { kind: "import", mime }, [])
  );
}
