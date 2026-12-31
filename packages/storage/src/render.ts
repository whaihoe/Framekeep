import { referenceSchema } from "./references.ts";
import { register, feather } from "./align.ts";
import { Problem } from "./problem.ts";
import { projectScreen } from "./projectScreen.ts";
import type { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import { z } from "zod";
import { restore, type Frame } from "../../pixels/src/locks.ts";
import { insertRevision } from "./project.ts";

const coordinate = z.number().min(0).max(1);
export const screenSchema = z.object({
  radius: z.number().min(0).max(50).optional(),
  corners: z.array(z.object({ x: coordinate, y: coordinate })).length(4),
  fit: z.enum(["contain", "cover", "stretch"]),
});
export const recipe = z.object({
  guides: referenceSchema.optional(),
  alignment: z.enum(["register", "cover", "fill"]).optional(),
  feather: z.number().int().min(0).max(64).optional(),
  mode: z.enum(["merge", "place", "ai"]),
  second: z.string().max(6000000).optional(),
  secondName: z.string().max(80).optional(),
  priority: z.enum(["first", "second"]).optional(),
  other: z.string().max(64),
  mask: z.string().max(6000000),
  label: z.string().max(80),
  prompt: z.string().max(2000),
  screen: screenSchema.optional(),
  scale: z.number().min(5).max(150),
  angle: z.number().min(-180).max(180),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});
export type Edit = z.infer<typeof recipe>;
export { Problem };
export function source(db: DatabaseSync, id: string) {
  const row = db
    .prepare(
      "SELECT original,title,recipe FROM image_data JOIN revision ON asset_id=image_id WHERE revision.id=?",
    )
    .get(id);
  if (!row) throw new Problem("Image unavailable.");
  return {
    bytes: row.original as Uint8Array,
    title: String(row.title),
    recipe: JSON.parse(String(row.recipe)),
  };
}
const options = { limitInputPixels: 16000000, failOn: "warning" as const };
export async function decode(bytes: Uint8Array): Promise<Frame> {
  const { data, info } = await sharp(bytes, options)
    .autoOrient()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, rgba: data };
}
function image({ width, height, rgba }: Frame) {
  return sharp(rgba, { raw: { width, height, channels: 4 } });
}
export async function maskFor(edit: Edit, frame: Frame) {
  if (!edit.mask) return Buffer.alloc(frame.width * frame.height);
  const png = Buffer.from(edit.mask, "base64");
  const decoder = sharp(png, options);
  const meta = await decoder.metadata();
  if (
    meta.format !== "png" ||
    meta.width !== frame.width ||
    meta.height !== frame.height ||
    !meta.hasAlpha
  )
    throw new Problem("Selection does not match this image.");
  const keep = await decoder.extractChannel("alpha").raw().toBuffer();
  for (let i = 0; i < keep.length; i++) keep[i] = keep[i] >= 128 ? 255 : 0;
  return keep;
}
export async function outbound(db: DatabaseSync, id: string, edit: Edit) {
  const frame = await decode(source(db, id).bytes);
  const keep = await maskFor(edit, frame);
  if (!edit.prompt.trim() || !keep.includes(255) || !keep.includes(0))
    throw new Problem("Describe the edit and paint part of the image to keep.");
  const original = await image(frame).png().toBuffer();
  const mask = await sharp(keep, {
    raw: { width: frame.width, height: frame.height, channels: 1 },
  })
    .png()
    .toBuffer();
  return {
    original,
    mask,
    requiredSize: { width: frame.width, height: frame.height },
  };
}
async function place(base: Frame, asset: Uint8Array, edit: Edit) {
  const { width, height } = base;
  const item = await decode(asset);
  if (edit.screen) return projectScreen(base, item, edit.screen);
  const ratio =
    (Math.min(width / item.width, height / item.height) * edit.scale) / 100;
  const w = Math.max(1, Math.round(item.width * ratio)),
    h = Math.max(1, Math.round(item.height * ratio));
  if ((w + h) ** 2 > 64000000)
    throw new Problem("Reduce placement size before rotating.");
  const { data, info } = await image(item)
    .resize(w, h, { fit: "fill" })
    .rotate(edit.angle, { background: "#00000000" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const left = Math.round((width * edit.x) / 100 - info.width / 2),
    top = Math.round((height * edit.y) / 100 - info.height / 2);
  const clipped = await sharp(data, { limitInputPixels: 64000000 })
    .extract({
      left: Math.max(0, -left),
      top: Math.max(0, -top),
      width: Math.min(width, left + info.width) - Math.max(0, left),
      height: Math.min(height, top + info.height) - Math.max(0, top),
    })
    .png()
    .toBuffer();
  return image(base)
    .composite([
      { input: clipped, left: Math.max(0, left), top: Math.max(0, top) },
    ])
    .raw()
    .toBuffer();
}
export async function render(
  db: DatabaseSync,
  id: string,
  edit: Edit,
  generated?: Uint8Array,
) {
  const base = await decode(source(db, id).bytes);
  const { width, height } = base;
  const keep = await maskFor(edit, base);
  let count = keep.reduce((n, b) => n + (b === 255 ? 1 : 0), 0);
  if (!count && edit.mode !== "place")
    throw new Problem("Paint a region to keep first.");
  if (count === width * height && !(edit.mode === "merge" && edit.second))
    throw new Problem("Leave some pixels open for the edit.");
  if (!generated && (!edit.other || edit.other === id || edit.mode === "ai"))
    throw new Problem("Choose a different image.");
  let rgba: Uint8Array;
  let second: Buffer | undefined;
  if (generated) {
    const result = await decode(generated);
    if (edit.alignment)
      rgba = await image(result)
        .resize(width, height, {
          fit: edit.alignment === "cover" ? "cover" : "fill",
        })
        .raw()
        .toBuffer();
    else if (result.width !== width || result.height !== height)
      throw new Problem(
        "Provider dimensions changed. Do not resubmit this job.",
      );
    else rgba = result.rgba;
  } else {
    const other = source(db, edit.other).bytes;
    if (edit.mode === "merge" && edit.second) {
      const otherFrame = await decode(other);
      if (otherFrame.width !== width || otherFrame.height !== height)
        throw new Problem(
          "Exact locks from two sources need matching dimensions.",
        );
      second = await maskFor({ ...edit, mask: edit.second }, otherFrame);
      let overlap = 0;
      for (let i = 0; i < keep.length; i++) {
        if (!second[i]) continue;
        if (keep[i]) {
          overlap++;
          if (edit.priority === "second") keep[i] = 0;
          else second[i] = 0;
        } else count++;
      }
      if (overlap && !edit.priority)
        throw new Problem(
          overlap.toLocaleString() +
            " pixels overlap. Choose which image goes on top.",
        );
      if (!second.includes(255) || !keep.includes(255))
        throw new Problem(
          "One selection is entirely hidden. Adjust the masks or order.",
        );
      rgba = otherFrame.rgba;
    } else
      rgba =
        edit.mode === "place"
          ? await place(base, other, edit)
          : await sharp(other, options)
              .autoOrient()
              .resize(width, height, {
                fit:
                  edit.alignment && edit.alignment !== "cover"
                    ? "fill"
                    : "cover",
                position: "centre",
              })
              .toColourspace("srgb")
              .ensureAlpha()
              .raw()
              .toBuffer();
  }
  if (edit.alignment === "register" && !second && edit.mode !== "place")
    rgba = register(base, rgba, keep);
  if (edit.feather) feather(base, rgba, keep, edit.feather, second);
  const result = restore({ width, height, rgba }, [{ source: base, keep }]);
  const bytes = await image(result).png().toBuffer();
  const decoded = await decode(bytes);
  for (let i = 0; i < keep.length; i++) {
    if (!keep[i] && !second?.[i]) continue;
    const target = keep[i] ? base.rgba : rgba;
    for (let c = 4 * i; c < 4 * i + 4; c++)
      if (decoded.rgba[c] !== target[c])
        throw new Problem("Export verification failed. No revision saved.");
  }
  return { bytes, width, height, count };
}
export async function commitEdit(
  db: DatabaseSync,
  id: string,
  edit: Edit,
  generated?: Uint8Array,
  request?: string,
  localJob?: string,
  previous?: string,
) {
  const { bytes, width, height, count } = await render(db, id, edit, generated);
  const thumbnail = await sharp(bytes)
    .resize(640, 640, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  const title =
    (edit.label.trim() || source(db, id).title.replace(/\.png$/i, "")) +
    " · " +
    { merge: "Merge", place: "Placement", ai: "AI edit" }[edit.mode];
  const child = insertRevision(
    db,
    title,
    bytes,
    { width, height, thumbnail },
    { kind: edit.mode, edit, count },
    generated ? [id] : [id, edit.other],
    request,
    localJob,
    previous,
  );
  return { child, count };
}
