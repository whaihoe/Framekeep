import type { DatabaseSync } from "node:sqlite";
import { list } from "./project.ts";
import { source, commitEdit, recipe, Problem, type Edit } from "./render.ts";
export async function saveVersion(
  db: DatabaseSync,
  id: string,
  edit: Edit,
  previous: string,
) {
  const rows = list(db, true);
  const target = rows.find((i) => i.id === previous);
  if (
    !target ||
    target.archived ||
    target.successor ||
    edit.mode === "ai" ||
    (id !== previous &&
      (target.parents[0] !== id || target.parents.length !== 2))
  )
    throw new Problem(
      "Choose a current composition or save a separate branch.",
    );
  return commitEdit(db, id, edit, undefined, undefined, undefined, previous);
}
export async function reapply(db: DatabaseSync, id: string) {
  const rows = list(db, true);
  function latest(parent: string) {
    let row = rows.find((i) => i.id === parent);
    while (row?.successor && row.successor !== id) {
      const next = row.successor;
      row = rows.find((i) => i.id === next);
    }
    if (!row || row.archived) throw new Problem("Restore the source first.");
    return String(row.id);
  }
  const current = rows.find((i) => i.id === id);
  if (
    !current ||
    current.archived ||
    current.successor ||
    current.parents.length !== 2
  )
    throw new Problem("Choose the latest local composition.");
  const [base, other] = current.parents.map(latest);
  if (base === current.parents[0] && other === current.parents[1])
    throw new Problem("Sources are current.");
  const edit = recipe.parse(source(db, id).recipe.edit);
  return commitEdit(
    db,
    base,
    { ...edit, other },
    undefined,
    undefined,
    undefined,
    id,
  );
}
