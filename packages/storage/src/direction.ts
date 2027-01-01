import { list } from "./project.ts";
import { projectBrief } from "./projectBrief.ts";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { Problem } from "./problem.ts";

const decision = z.object({
  state: z.enum(["undecided", "approved", "rejected", "reusable"]),
  note: z.string().trim().max(500),
  active: z.boolean(),
});
export function contextFor(db: DatabaseSync) {
  const active = db
    .prepare("SELECT value FROM settings WHERE name='direction'")
    .get()?.value;
  const decisions = db
    .prepare(
      "SELECT id,title,value FROM revision JOIN settings ON name='decision:'||id",
    )
    .all()
    .map(({ id, title, value }) => ({
      id,
      title,
      ...JSON.parse(String(value)),
    }));
  const requests = db
    .prepare(
      "SELECT request_id AS request,status,json_extract(command,'$.parent') AS parent,json_extract(command,'$.prompt') AS prompt FROM job WHERE json_extract(command,'$.kind')='codex' AND status IN ('queued','failed') ORDER BY rowid DESC",
    )
    .all();
  return { active, decisions, requests, projectBrief: projectBrief(db) };
}
export function decide(db: DatabaseSync, id: string, input: unknown) {
  const { state, note, active } = decision.parse(input);
  if (!db.prepare("SELECT 1 FROM revision WHERE id=?").get(id))
    throw new Problem("Unknown image.");
  if (active && state === "rejected")
    throw new Problem(
      "Choose a different direction before rejecting this image.",
    );
  const save = db.prepare("INSERT OR REPLACE INTO settings VALUES (?,?)");
  db.exec("BEGIN IMMEDIATE");
  try {
    save.run("decision:" + id, JSON.stringify({ state, note }));
    if (active) save.run("direction", id);
    else
      db.prepare("DELETE FROM settings WHERE name='direction' AND value=?").run(
        id,
      );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function cancelRequest(db: DatabaseSync, request: string) {
  if (
    !db
      .prepare(
        "UPDATE job SET status='cancelled' WHERE request_id=? AND json_extract(command,'$.kind')='codex' AND status IN ('queued','failed')",
      )
      .run(request).changes
  )
    throw new Problem("Request no longer open.");
}

export function planningAssets(db: DatabaseSync) {
  const { active, decisions } = contextFor(db);
  const rows = new Map(list(db, true).map((row) => [row.id, row]));
  const latest = (id: string) => {
    let row = rows.get(id);
    const seen = new Set();
    while (row?.successor) {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      row = rows.get(row.successor);
    }
    if (row && !row.archived) return row;
  };
  const reusable = decisions.filter(
    (d) =>
      latest(d.id)?.id === d.id && ["approved", "reusable"].includes(d.state),
  );
  const byId = new Map(decisions.map((d) => [d.id, d.state]));
  const review = decisions.flatMap((d) => {
    if (d.state === "rejected") return [];
    const row = latest(d.id);
    if (!row || (byId.has(row.id) && byId.get(row.id) !== "undecided"))
      return [];
    return [
      {
        id: row.id,
        title: row.title,
        state: "undecided",
        parents: row.parents,
        sourceOfNote: d.id,
        note: d.note,
      },
    ];
  });
  return {
    active:
      active && latest(String(active))?.id === active ? active : undefined,
    reusable,
    review,
  };
}
