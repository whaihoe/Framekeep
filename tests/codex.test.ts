import { queueBrief, reviewGuides } from "../packages/storage/src/briefs.ts";
import { freeze, saveSet } from "../packages/storage/src/references.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import sharp from "sharp";
import {
  openProject,
  list,
  addImage,
} from "../packages/storage/src/project.ts";
import { decode, source } from "../packages/storage/src/render.ts";

test("Codex publication stays in the output folder and applies a frozen selection exactly once", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framekeep-codex-"));
  const file = join(dir, "test.sqlite");
  const db = openProject(file);
  const client = new Client({ name: "test", version: "1" });
  t.after(async () => {
    await client.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const outputs = join(dir, "generated_images");
  mkdirSync(outputs);
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        "--import",
        "tsx",
        "apps/mcp/src/main.ts",
        "--project",
        "--codex-images",
      ],
      env: { FRAMEKEEP_PROJECT_FILE: file, CODEX_HOME: dir },
    }),
  );
  const read = async (name: string, args: Record<string, unknown>) => {
    const response = await client.callTool({
      name,
      arguments: { workspace: "default", ...args },
    });
    assert.ok(!response.isError);
    return JSON.parse((response.content as { text: string }[])[0].text);
  };
  const original = (await read("project_context", {})).projectBrief;
  const saved = await read("set_project_brief", {
    projectBrief: { ...original, hardware: "apple", notes: "Warm stone" },
  });
  const prepared = await read("prepare_shot", { prompt: "laptop mockup" });
  assert.match(prepared.prompt, /MacBook Pro/);
  assert.match(prepared.prompt, /Warm stone/);
  const shot = queueBrief(db, {
    prompt: "Phone mockup",
    parent: "",
    references: [],
  });
  await read("set_project_brief", {
    projectBrief: { ...original, revision: saved.revision },
  });
  const snapshot = await read("get_codex_request", { request: shot.request });
  assert.match(snapshot.prompt, /Warm stone/);
  assert.match(snapshot.prompt, /Dynamic Island/);
  assert.equal(snapshot.originalPrompt, "Phone mockup");
  await client.callTool({
    name: "close_codex_request",
    arguments: { workspace: "default", request: shot.request },
  });
  const png = (background: string, width = 2) =>
    sharp({ create: { width, height: 1, channels: 4, background } })
      .png()
      .toBuffer();
  const parent = await addImage(db, "original", await png("red"));
  const mask = await sharp(Buffer.from([0, 0, 0, 255, 0, 0, 0, 0]), {
    raw: { width: 2, height: 1, channels: 4 },
  })
    .png()
    .toBuffer();
  const request = randomUUID();
  const edit = {
    mode: "ai",
    mask: mask.toString("base64"),
    prompt: "Paint blue",
  };
  db.prepare(
    "INSERT INTO job(request_id,command,status) VALUES (?,?,'queued')",
  ).run(
    request,
    JSON.stringify({ kind: "codex", parent, edit, prompt: edit.prompt }),
  );
  const brief = await client.callTool({
    name: "get_codex_request",
    arguments: { request },
  });
  assert.equal((brief.content as unknown[]).length, 3);
  const publish = (file: string, id = request) =>
    client.callTool({
      name: "publish_codex_image",
      arguments: { request: id, file, title: "New sky" },
    });
  writeFileSync(join(dir, "outside.png"), await png("blue"));
  writeFileSync(join(outputs, "bad.png"), "invalid");
  writeFileSync(join(outputs, "wrong.png"), await png("blue", 1));
  writeFileSync(join(outputs, "ok.png"), await png("blue"));
  for (const name of [
    "../outside.png",
    join(dir, "outside.png"),
    "bad.png",
    "wrong.png",
  ])
    assert.ok((await publish(name)).isError);
  assert.ok((await publish("ok.png", randomUUID())).isError);
  assert.equal(list(db).length, 1);
  assert.equal(
    db.prepare("SELECT status FROM job WHERE request_id=?").get(request)
      ?.status,
    "failed",
  );
  const aligned = await client.callTool({
    name: "publish_codex_image",
    arguments: {
      file: "wrong.png",
      title: "Test",
      request,
      alignment: "register",
      preview: true,
    },
  });
  assert.ok(!aligned.isError);
  assert.equal(list(db).length, 1);
  const closed = randomUUID();
  db.prepare(
    "INSERT INTO job(request_id,command,status) VALUES (?,?,'queued')",
  ).run(closed, JSON.stringify({ kind: "codex", parent }));
  assert.ok(
    !(
      await client.callTool({
        name: "close_codex_request",
        arguments: { request: closed },
      })
    ).isError,
  );
  assert.ok((await publish("ok.png", closed)).isError);
  const first = await publish("ok.png");
  assert.ok(!first.isError);
  assert.deepEqual(await publish("ok.png"), first);
  const rows = list(db);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].parents, [parent]);
  assert.deepEqual(
    Array.from((await decode(source(db, String(rows[1].id)).bytes)).rgba),
    [255, 0, 0, 255, 0, 0, 255, 255],
  );

  const args = {
    request: randomUUID(),
    source: parent,
    other: rows[1].id,
    mode: "place",
    screen: {
      fit: "stretch",
      corners: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
    },
  };
  const place = () =>
    client.callTool({ name: "place_screenshot", arguments: args });
  const placed = await place();
  assert.ok(!placed.isError);
  assert.deepEqual(await place(), placed);
  assert.deepEqual(list(db)[2].parents, [parent, rows[1].id]);
  args.screen.fit = "cover";
  assert.ok((await place()).isError);
  assert.equal(list(db).length, 3);
  const standalone = () =>
    client.callTool({
      name: "publish_codex_image",
      arguments: { file: "wrong.png", title: "Reuse" },
    });
  const added = await standalone();
  assert.ok(!added.isError);
  assert.deepEqual(await standalone(), added);
  assert.equal(list(db).length, 4);
  const references = [
    {
      slot: 1,
      id: parent,
      role: "Style",
      note: "Warm light",
      crop: { left: 0, top: 0, right: 0.5, bottom: 1 },
    },
    { slot: 3, id: rows[1].id, role: "Screen", note: "Keep blank" },
  ];
  const prompt = "Use @1 on the wall. Reserve @3.";
  const set = { name: "Campaign", references, prompt };
  assert.equal(saveSet(db, set).length, 1);
  assert.throws(() => saveSet(db, set));
  assert.throws(() => freeze(db, references, "Remove @2"));
  assert.throws(() => freeze(db, [references[0], references[0]], prompt));
  assert.throws(() => freeze(db, [{ ...references[0], id: randomUUID() }], ""));
  const frozen = freeze(db, references, prompt);
  const visual = await reviewGuides(db, frozen);
  assert.equal(visual[1].preview, null);
  const guided = randomUUID();
  db.prepare(
    "INSERT INTO job(request_id,command,status) VALUES (?,?,'queued')",
  ).run(
    guided,
    JSON.stringify({ kind: "codex", parent: "", references: frozen, prompt }),
  );
  const pickup = async (folder: string) =>
    client.callTool({ name: "get_codex_request", arguments: { folder } });
  assert.ok((await pickup("wrong name")).isError);
  const single = await pickup("Local project");
  assert.equal(
    JSON.parse((single.content as { text: string }[])[0].text).request,
    guided,
  );
  const other = queueBrief(db, {
    prompt: "Second",
    parent: "",
    references: [],
  });
  const ambiguous = await pickup("Local project");
  assert.equal(
    JSON.parse((ambiguous.content as { text: string }[])[0].text).status,
    "ambiguous",
  );
  db.prepare("UPDATE job SET status='cancelled' WHERE request_id=?").run(
    other.request,
  );
  const guides = await client.callTool({
    name: "get_codex_request",
    arguments: { request: guided },
  });
  const parts = guides.content as { type: string; text: string }[];
  assert.deepEqual(
    parts.map((c) => c.type),
    ["text", "text", "image", "text"],
  );
  const guide = Buffer.from(
    (parts[2] as unknown as { data: string }).data,
    "base64",
  );
  assert.equal(visual[0].preview, guide.toString("base64"));
  assert.equal((await sharp(guide).metadata()).width, 1);
  assert.match(parts[1].text, /Warm light/);
  assert.equal(JSON.parse(parts[3].text).withheld, true);
  assert.ok(!(await publish("ok.png", guided)).isError);
  const guidedRow = list(db).at(-1)!;
  assert.deepEqual(guidedRow.references, [parent, rows[1].id]);
  assert.deepEqual(guidedRow.parents, []);
  assert.deepEqual(source(db, String(guidedRow.id)).recipe.references, frozen);
});

test("Resuming a pending visual brief does not create another generation", (t) => {
  const db = openProject(":memory:");
  t.after(() => db.close());
  const brief = { prompt: "Test", parent: "", references: [] };
  const first = queueBrief(db, { ...brief, position: { x: 20, y: 400 } });
  assert.deepEqual(queueBrief(db, brief), {
    request: first.request,
    reused: true,
  });
  assert.notEqual(
    queueBrief(db, { ...brief, prompt: "New" }).request,
    first.request,
  );
  db.prepare("UPDATE job SET status='cancelled' WHERE request_id=?").run(
    first.request,
  );
  assert.notEqual(queueBrief(db, brief).request, first.request);
});
