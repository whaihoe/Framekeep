import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openProject } from "../packages/storage/src/project.ts";
import {
  library,
  createProject,
  projects,
} from "../packages/storage/src/library.ts";
test("named projects reopen independently and reject invalid IDs", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framekeep-projects-"));
  const path = join(dir, "default.sqlite");
  const root = openProject(path);
  const scope = library(root, false, path);
  t.after(() => {
    scope.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const item = createProject(root, "Studio", path);
  assert.equal(projects(root).length, 2);
  assert.throws(() => createProject(root, " studio ", path));
  assert.throws(() => scope.get("../../escape"));
  assert.throws(() => scope.get(crypto.randomUUID()));
  const other = scope.get(item.id);
  other.prepare("INSERT INTO settings VALUES ('test','named')").run();
  assert.equal(
    root.prepare("SELECT * FROM settings WHERE name='test'").get(),
    undefined,
  );
  const again = library(openProject(path, true), true, path);
  try {
    assert.equal(
      again
        .get(item.id)
        .prepare("SELECT value FROM settings WHERE name='test'")
        .get()?.value,
      "named",
    );
  } finally {
    again.close();
  }
});
