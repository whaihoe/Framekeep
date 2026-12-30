import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Edit } from "./render.ts";

export function readDraft(db: DatabaseSync, id: string) {
  const row = db
    .prepare("SELECT draft,version FROM editor WHERE revision_id=?")
    .get(id);
  return {
    version: Number(row?.version ?? 0),
    draft: row?.draft ? (JSON.parse(String(row.draft)) as Edit) : null,
  };
}

export function checkpoints(db: DatabaseSync, id: string) {
  return db
    .prepare(
      "SELECT id,name,created FROM checkpoint WHERE source=? ORDER BY rowid DESC",
    )
    .all(id);
}

export function checkpoint(
  db: DatabaseSync,
  id: string,
  name: string,
  edit: Edit,
) {
  db.prepare(
    "INSERT INTO checkpoint(id,source,name,created,draft) VALUES (?,?,?,?,?)",
  ).run(randomUUID(), id, name, Date.now(), JSON.stringify(edit));
}

// Check and write in a single transaction, including any recovery copy.
export function saveDraft(
  db: DatabaseSync,
  id: string,
  edit: Edit,
  expected: number,
  backup?: string,
) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const current = readDraft(db, id);
    const value = JSON.stringify(edit);
    const same = JSON.stringify(current.draft) === value;
    if (!same && current.version !== expected) {
      db.exec("ROLLBACK");
      return null;
    }
    if (!same) {
      if (backup && current.draft) checkpoint(db, id, backup, current.draft);
      db.prepare(
        `INSERT INTO editor(revision_id,draft,version) VALUES (?,?,1)
 ON CONFLICT(revision_id) DO UPDATE SET draft=excluded.draft,version=editor.version+1`,
      ).run(id, value);
    }
    db.exec("COMMIT");
    return { version: current.version + Number(!same) };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
