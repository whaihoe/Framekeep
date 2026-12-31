import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { guideImage, instruction, type Frozen } from "./references.ts";
import type { Edit } from "./render.ts";

export async function reviewGuides(db: DatabaseSync, refs: Frozen[]) {
  return Promise.all(
    refs.map(async (r) => ({
      slot: r.slot,
      description: instruction(r),
      preview:
        r.role === "Screen"
          ? null
          : Buffer.from(await guideImage(db, r)).toString("base64"),
    })),
  );
}

export function queueBrief(
  db: DatabaseSync,
  brief: { parent: string; prompt: string; edit?: Edit; references: Frozen[] },
) {
  const command = JSON.stringify({ kind: "codex", ...brief });
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare(
        "SELECT request_id FROM job WHERE status IN ('queued','failed') AND command=? ORDER BY rowid DESC LIMIT 1",
      )
      .get(command);
    const request = existing ? String(existing.request_id) : randomUUID();
    if (!existing)
      db.prepare(
        "INSERT INTO job(request_id,command,status) VALUES (?,?,'queued')",
      ).run(request, command);
    db.exec("COMMIT");
    return { request, reused: !!existing };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
