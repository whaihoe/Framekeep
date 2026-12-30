import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { z } from "zod";
import { openProject, projectFile } from "./project.ts";
export const workspaceId = z.union([z.literal("default"), z.uuid()]).optional();
export function projects(root: DatabaseSync) {
  const entries = root
    .prepare(
      "SELECT name,value FROM settings WHERE name LIKE 'project:%' ORDER BY rowid",
    )
    .all();
  return [
    {
      id: "default",
      name: String(
        root.prepare("SELECT value FROM settings WHERE name='root-name'").get()
          ?.value ?? "Local project",
      ),
    },
    ...entries.map((row) => ({
      id: String(row.name).slice(8),
      name: String(row.value),
    })),
  ];
}
export function createProject(
  root: DatabaseSync,
  name: string,
  path = projectFile,
) {
  const title = z.string().trim().min(1).max(60).parse(name);
  if (
    projects(root).some(
      (p) =>
        p.name.normalize("NFKC").toLowerCase() ===
        title.normalize("NFKC").toLowerCase(),
    )
  )
    throw Error("Choose a unique project name.");
  const id = randomUUID();
  openProject(path + "." + id + ".sqlite").close();
  root.prepare("INSERT INTO settings VALUES (?,?)").run("project:" + id, title);
  return { id, name: title };
}
export function library(
  root: DatabaseSync,
  readOnly = false,
  path = projectFile,
) {
  const open = new Map<string, DatabaseSync>();
  return {
    get(id = "default") {
      if (id === "default") return root;
      z.uuid().parse(id);
      let db = open.get(id);
      if (!db) {
        const file = path + "." + id + ".sqlite";
        if (
          !root
            .prepare("SELECT 1 FROM settings WHERE name=?")
            .get("project:" + id) ||
          !existsSync(file)
        )
          throw Error("Project unavailable");
        db = openProject(file, readOnly);
        open.set(id, db);
      }
      return db;
    },
    close() {
      for (const db of open.values()) db.close();
      open.clear();
      root.close();
    },
  };
}
