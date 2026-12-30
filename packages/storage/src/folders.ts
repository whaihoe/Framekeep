import type { DatabaseSync } from "node:sqlite";
import { projects, workspaceId, type library } from "./library.ts";
import { source, Problem } from "./render.ts";
import { list, existingImage, insertRevision, decodePng } from "./project.ts";
import { z } from "zod";
type Catalog = ReturnType<typeof library>;
const norm = (value: string) => value.trim().normalize("NFKC").toLowerCase();

export function renameFolder(root: DatabaseSync, id: string, name: string) {
  workspaceId.parse(id);
  const title = z.string().trim().min(1).max(60).parse(name);
  const all = projects(root);
  if (
    !all.some((p) => p.id === id) ||
    all.some((p) => p.id !== id && norm(p.name) === norm(title))
  )
    throw new Problem("Choose an existing folder and a unique name.");
  root
    .prepare("INSERT OR REPLACE INTO settings VALUES (?,?)")
    .run(id === "default" ? "root-name" : "project:" + id, title);
}
export function folderIndex(
  root: DatabaseSync,
  catalog: Catalog,
  folder = "",
  workspace?: string,
) {
  const entries = projects(root).filter(
    (p) => !workspace || p.id === workspace,
  );
  const exact = entries.filter((p) => norm(p.name) === norm(folder));
  return (
    exact.length
      ? exact
      : entries.filter((p) => norm(p.name).includes(norm(folder)))
  ).map((p) => {
    try {
      const db = catalog.get(p.id);
      const active = db
        .prepare("SELECT value FROM settings WHERE name='direction'")
        .get()?.value;
      const images = list(db, true)
        .filter((i) => !i.archived && !i.successor)
        .map((i) => ({
          id: String(i.id),
          title: String(i.title),
          active: i.id === active,
        }));
      return { ...p, images, unavailable: false };
    } catch {
      return { ...p, images: [], unavailable: true };
    }
  });
}
export function findImages(
  root: DatabaseSync,
  catalog: Catalog,
  query: string,
  folder?: string,
  workspace?: string,
) {
  const entries = folderIndex(root, catalog, folder, workspace);
  const terms = norm(query).split(/\s+/);
  const matches = entries.flatMap((p) =>
    p.images
      .filter((i) => terms.every((word) => norm(i.title).includes(word)))
      .map((i) => ({ ...i, workspace: p.id, folder: p.name })),
  );
  const unavailable = entries.filter((p) => p.unavailable).map((p) => p.name);
  return {
    status: unavailable.length
      ? "incomplete"
      : matches.length === 1
        ? "unique"
        : matches.length
          ? "ambiguous"
          : "missing",
    unavailable,
    matches,
  };
}
export async function copyImage(
  catalog: Catalog,
  from: string,
  to: string,
  id: string,
) {
  if (from === to) throw new Problem("Choose a different folder.");
  const item = source(catalog.get(from), id);
  const target = catalog.get(to);
  const bytes = Buffer.from(item.bytes);
  const decoded = await decodePng(bytes);
  return (
    existingImage(target, bytes) ??
    insertRevision(target, item.title, bytes, decoded, { kind: "import" }, [])
  );
}
