import sharp from "sharp";
import { preview } from "./project.ts";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { Problem } from "./problem.ts";

const fraction = z.number().min(0).max(1);
const crop = z
  .object({ left: fraction, top: fraction, right: fraction, bottom: fraction })
  .refine((r) => r.right - r.left >= 0.02 && r.bottom - r.top >= 0.02);
export const referenceSchema = z
  .array(
    z.object({
      id: z.uuid(),
      crop: crop.optional(),
      slot: z.number().int().min(1).max(5),
      role: z.enum([
        "Guide",
        "Subject",
        "Setting",
        "Lighting",
        "Style",
        "Composition",
        "Screen",
      ]),
      note: z.string().trim().max(240).default(""),
    }),
  )
  .max(5);
export type Ref = z.infer<typeof referenceSchema>[number];
export type Frozen = Ref & { title: string; width: number; height: number };
export function freeze(
  db: DatabaseSync,
  input: unknown,
  prompt: string,
  base = "",
): Frozen[] {
  const refs = referenceSchema.parse(input);
  if (
    new Set(refs.map((r) => r.slot)).size !== refs.length ||
    new Set(refs.map((r) => r.id)).size !== refs.length ||
    refs.some((r) => r.id === base)
  )
    throw new Problem("Choose distinct reference images and slots.");
  for (const token of prompt.matchAll(/@(\d+)\b/g))
    if (!refs.some((r) => String(r.slot) === token[1]))
      throw new Problem("Replace the missing reference " + token[0] + ".");
  return refs.map((r) => {
    if (r.role === "Screen" && r.crop)
      throw new Problem("Screen placement uses the full image.");
    const row = db
      .prepare(
        "SELECT title,width,height FROM revision r JOIN asset a ON a.id=r.image_id LEFT JOIN editor e ON e.revision_id=r.id WHERE r.id=? AND coalesce(e.archived,0)=0 AND NOT EXISTS(SELECT 1 FROM settings WHERE name='next:'||r.id)",
      )
      .get(r.id);
    if (!row)
      throw new Problem(
        "Reference @" +
          r.slot +
          " is missing or has a newer version. Choose its replacement.",
      );
    return {
      ...r,
      title: String(row.title),
      width: Number(row.width),
      height: Number(row.height),
    };
  });
}
export function sets(db: DatabaseSync) {
  return db
    .prepare(
      "SELECT substr(name,5) AS name,value FROM settings WHERE name LIKE 'kit:%' ORDER BY name",
    )
    .all()
    .map((row) => ({
      name: String(row.name),
      ...JSON.parse(String(row.value)),
    }));
}
export function saveSet(db: DatabaseSync, data: unknown) {
  const { name, prompt, references } = z
    .object({
      name: z.string().trim().min(1).max(60),
      prompt: z.string().max(2000),
      references: referenceSchema.min(1),
    })
    .parse(data);
  freeze(db, references, prompt);
  if (
    !db
      .prepare("INSERT OR IGNORE INTO settings VALUES (?,?)")
      .run("kit:" + name, JSON.stringify({ prompt, references })).changes
  )
    throw new Problem("Choose a new set name.");
  return sets(db);
}
export function instruction(ref: Frozen) {
  return (
    "@" +
    ref.slot +
    " · " +
    ref.role +
    " · " +
    ref.width +
    " × " +
    ref.height +
    " · " +
    (ref.role === "Screen"
      ? "Reserve a blank display of this aspect ratio. Do not draw interface or lettering. The original stays local for placement."
      : ref.role === "Guide"
        ? "Follow this numbered image’s direction in the prompt."
        : "Use only for " + ref.role.toLowerCase() + ".") +
    " " +
    ref.note
  );
}

export async function guideImage(db: DatabaseSync, ref: Frozen) {
  if (ref.role === "Screen")
    throw new Problem("Screens are reserved for local placement.");
  const bytes = preview(db, ref.id);
  if (!bytes) throw new Problem("Missing reference.");
  if (!ref.crop) return bytes;
  const img = sharp(bytes);
  const { width, height } = await img.metadata();
  const { left, top, right, bottom } = crop.parse(ref.crop);
  const x = Math.floor(left * width),
    y = Math.floor(top * height);
  return img
    .extract({
      left: x,
      top: y,
      width: Math.ceil(right * width) - x,
      height: Math.ceil(bottom * height) - y,
    })
    .png()
    .toBuffer();
}
