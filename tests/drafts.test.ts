import { createServer } from "node:http";
import { once } from "node:events";
import { projectApi } from "../apps/api/src/projects/http.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import {
  checkpoint,
  checkpoints,
  readDraft,
  saveDraft,
} from "../packages/storage/src/drafts.ts";
import { openProject, addImage } from "../packages/storage/src/project.ts";
import type { Edit } from "../packages/storage/src/render.ts";

const edit: Edit = {
  mode: "place",
  other: "asset",
  prompt: "winter",
  label: "Label",
  mask: "",
  x: 11,
  y: 55,
  scale: 45,
  angle: 28,
};
async function fixture(file = ":memory:") {
  const db = openProject(file);
  const bytes = await sharp({
    create: { width: 2, height: 2, background: "red", channels: 4 },
  })
    .png()
    .toBuffer();
  const id = await addImage(db, "First", bytes);
  return { db, id };
}

test("concurrent drafts reject stale writes and safely acknowledge a lost save response", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framekeep-tabs-"));
  const file = join(dir, "test.sqlite");
  const { db, id } = await fixture(file);
  const second = openProject(file);
  t.after(() => {
    db.close();
    second.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const initial = readDraft(second, id);
  assert.deepEqual(initial, { draft: null, version: 0 });
  assert.deepEqual(saveDraft(db, id, edit, 0), { version: 1 });
  assert.deepEqual(saveDraft(db, id, edit, 0), { version: 1 });
  assert.equal(
    saveDraft(second, id, { ...edit, x: 42 }, initial.version),
    null,
  );
  assert.deepEqual(readDraft(second, id), { version: 1, draft: edit });
  assert.deepEqual(saveDraft(second, id, { ...edit, x: 42 }, 1), {
    version: 2,
  });
  assert.equal(saveDraft(db, id, edit, 1, "Before restore"), null);
  assert.equal(checkpoints(db, id).length, 0);
  assert.equal(readDraft(db, id).draft?.x, 42);
});

test("restores and recipe reuse retain earlier settings, names and archive state", async (t) => {
  const { db, id } = await fixture();
  t.after(() => db.close());
  db.prepare(
    "INSERT INTO editor(revision_id,draft,archived) VALUES(?,?,1)",
  ).run(id, JSON.stringify(edit));
  checkpoint(db, id, "Original", edit);
  const next = { ...edit, angle: 77, prompt: "late autumn" };
  assert.deepEqual(saveDraft(db, id, next, 0, "Before recipe reuse"), {
    version: 1,
  });
  assert.deepEqual(saveDraft(db, id, edit, 1, "Before restore"), {
    version: 2,
  });
  assert.deepEqual(
    checkpoints(db, id).map((r) => r.name),
    ["Before restore", "Before recipe reuse", "Original"],
  );
  const previous = db
    .prepare("SELECT draft FROM checkpoint WHERE source=? AND name=?")
    .get(id, "Before restore");
  assert.deepEqual(JSON.parse(String(previous?.draft)), next);
  assert.equal(
    db.prepare("SELECT archived FROM editor WHERE revision_id=?").get(id)
      ?.archived,
    1,
  );
  assert.deepEqual(readDraft(db, id).draft, edit);
});

test("a failed restore rolls back the backup and leaves the working draft intact", async (t) => {
  const { db, id } = await fixture();
  t.after(() => db.close());
  saveDraft(db, id, edit, 0);
  db.exec(
    "CREATE TRIGGER fail_update BEFORE UPDATE ON editor BEGIN SELECT RAISE(ABORT,'disk full'); END;",
  );
  assert.throws(
    () => saveDraft(db, id, { ...edit, label: "changed" }, 1, "Before restore"),
    /disk full/,
  );
  assert.equal(checkpoints(db, id).length, 0);
  assert.deepEqual(readDraft(db, id), { version: 1, draft: edit });
});

test("checkpoint routes isolate image IDs, reject stale restores and do not submit jobs", async (t) => {
  const { db, id } = await fixture();
  const second = await addImage(
    db,
    "Another",
    await sharp({
      create: { width: 2, height: 2, channels: 4, background: "blue" },
    })
      .png()
      .toBuffer(),
  );
  const server = createServer((req, res) => {
    void projectApi(db, req, res);
  });
  t.after(() => {
    server.close();
    db.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin =
    "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const workspace = await fetch(origin + "/workspace", {
    headers: { "sec-fetch-site": "same-origin" },
  });
  const cookie = workspace.headers.get("set-cookie")!.split(";")[0];
  const post = (action: string, data: object, target = id) =>
    fetch(origin + "/" + action + "?id=" + target, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  const pending = { ...edit, mode: "ai", prompt: "Winter fog" };
  const list = await (
    await post("checkpoint", { edit: pending, name: "Winter" })
  ).json();
  assert.equal(list.length, 1);
  const payload = { version: 0, checkpoint: list[0].id };
  assert.equal((await post("restore", payload, second)).status, 400);
  assert.equal((await post("draft", { edit, version: 0 })).status, 200);
  assert.equal((await post("restore", payload)).status, 409);
  assert.equal((await post("restore", { ...payload, version: 1 })).status, 200);
  const restored = await (await post("details", {})).json();
  assert.deepEqual(restored.draft, pending);
  assert.equal(restored.checkpoints[0].name, "Before restore");
  assert.equal(restored.version, 2);
  assert.deepEqual(restored.jobs, []);
  assert.equal(readDraft(db, second).draft, null);
});
