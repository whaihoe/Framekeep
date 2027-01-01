import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { emptyBrief, shotDirection, type ProjectBrief } from "./mockup.ts";
import { Problem } from "./problem.ts";
export const profileSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    hardware: z.enum(["auto", "apple", "neutral"]),
    notes: z.string().trim().max(800),
    portfolio: z.boolean(),
    realAssets: z.boolean(),
    series: z.boolean(),
  })
  .strict();
export function projectBrief(db: DatabaseSync): ProjectBrief {
  const row = db
    .prepare("SELECT value FROM settings WHERE name='project-brief'")
    .get();
  return row ? profileSchema.parse(JSON.parse(String(row.value))) : emptyBrief;
}
export function saveBrief(db: DatabaseSync, input: unknown) {
  const next = profileSchema.parse(input);
  const previous = next.revision++;
  const value = JSON.stringify(next);
  const saved =
    previous === 0
      ? db
          .prepare("INSERT OR IGNORE INTO settings VALUES ('project-brief',?)")
          .run(value)
      : db
          .prepare(
            "UPDATE settings SET value=? WHERE name='project-brief' AND json_extract(value,'$.revision')=?",
          )
          .run(value, previous);
  if (!saved.changes)
    throw new Problem("This brief changed elsewhere. Reopen it before saving.");
  return next;
}
export function freezeDirection(
  db: DatabaseSync,
  prompt: string,
  refs: { role: string; note: string }[],
) {
  const profile = projectBrief(db);
  return {
    ...shotDirection(profile, prompt, refs),
    revision: profile.revision,
  };
}
