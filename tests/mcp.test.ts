import { createProject, library } from "../packages/storage/src/library.ts";
import { copyImage, renameFolder } from "../packages/storage/src/folders.ts";
import { decide } from "../packages/storage/src/direction.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openProject,
  addImage,
  move,
} from "../packages/storage/src/project.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { frames, revisions } from "../packages/workspace/src/example.ts";

test(
  "stdio client discovers tools and receives the same graph and lossless preview as the canvas",
  { timeout: 15000 },
  async () => {
    const client = new Client({ name: "test", version: "1" });
    try {
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ["--import", "tsx", "apps/mcp/src/main.ts"],
        }),
      );
      assert.deepEqual(
        (await client.listTools()).tools.map((t) => t.name).sort(),
        ["get_canvas_tree", "preview_revision"],
      );
      const tree = await client.callTool({ name: "get_canvas_tree" });
      assert.deepEqual(tree.structuredContent, { revisions });
      const result = await client.callTool({
        name: "preview_revision",
        arguments: { id: "mix" },
      });
      const [image] = result.content as { type: string; data: string }[];
      assert.equal(image.type, "image");
      const pixels = await sharp(Buffer.from(image.data, "base64"))
        .raw()
        .toBuffer();
      assert.deepEqual(pixels, Buffer.from(frames.mix.rgba));
      assert.ok(
        (
          await client.callTool({
            name: "preview_revision",
            arguments: { id: "unknown" },
          })
        ).isError,
      );
    } finally {
      await client.close();
    }
  },
);

test("project mode reads new imports and position changes without exposing the original", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framekeep-mcp-"));
  const file = join(dir, "project.sqlite");
  const db = openProject(file);
  const client = new Client({ name: "project-test", version: "1" });
  t.after(async () => {
    await client.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "apps/mcp/src/main.ts", "--project"],
      env: { FRAMEKEEP_PROJECT_FILE: file },
    }),
  );
  const tree = async () =>
    (await client.callTool({ name: "get_canvas_tree" })).structuredContent;
  assert.deepEqual(await tree(), { revisions: [] });
  const bytes = await sharp({
    create: { width: 900, height: 450, channels: 4, background: "blue" },
  })
    .png()
    .toBuffer();
  const id = await addImage(db, "label.png", bytes);
  move(db, id, 11, -5);
  const scope = library(openProject(file), false, file);
  const studio = createProject(db, "Portfolio", file);
  const copied = await copyImage(scope, "default", studio.id, id);
  assert.equal(await copyImage(scope, "default", studio.id, id), copied);
  scope.close();
  const find = async (folder?: string) =>
    (
      await client.callTool({
        name: "find_images",
        arguments: { query: "LABEL", folder },
      })
    ).structuredContent as { status: string };
  assert.equal((await find())?.status, "ambiguous");
  assert.equal((await find("unknown"))?.status, "missing");
  renameFolder(db, studio.id, "Another Portfolio");
  assert.throws(() => renameFolder(db, "default", "another portfolio"));
  assert.deepEqual(await find("Another portfolio"), {
    status: "unique",
    matches: [
      {
        workspace: studio.id,
        folder: "Another Portfolio",
        title: "label.png",
        id: copied,
        active: false,
      },
    ],
    unavailable: [],
  });
  assert.deepEqual(await tree(), {
    revisions: [
      { id, title: "label.png", parents: [], position: { x: 11, y: -5 } },
    ],
  });
  const result = await client.callTool({
    name: "preview_revision",
    arguments: { id },
  });
  const [image] = result.content as { data: string }[];
  assert.equal(
    (await sharp(Buffer.from(image.data, "base64")).metadata()).width,
    640,
  );
  assert.ok(
    (
      await client.callTool({
        name: "preview_revision",
        arguments: { id: "mix" },
      })
    ).isError,
  );
});

test("opt-in MCP edits resolve named masks, retain both parents and deduplicate retries", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framekeep-edit-"));
  const file = join(dir, "test.sqlite");
  const db = openProject(file);
  const client = new Client({ name: "editing-test", version: "1" });
  t.after(async () => {
    await client.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const png = async (background: string) =>
    sharp({ create: { width: 10, height: 10, channels: 4, background } })
      .png()
      .toBuffer();
  const source = await addImage(db, "one", await png("red"));
  const other = await addImage(db, "two", await png("blue"));
  const selection = crypto.randomUUID();
  const mask = await sharp({
    create: { width: 5, height: 10, channels: 4, background: "white" },
  })
    .extend({ right: 5, background: "#00000000" })
    .png()
    .toBuffer();
  db.prepare("INSERT INTO selection VALUES(?,?,?,?)").run(
    selection,
    source,
    "Cap",
    mask.toString("base64"),
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        "--import",
        "tsx",
        "apps/mcp/src/main.ts",
        "--project",
        "--local-edits",
      ],
      env: { FRAMEKEEP_PROJECT_FILE: file },
    }),
  );
  const names = await client.callTool({ name: "list_selections" });
  assert.deepEqual(names.structuredContent, {
    selections: [{ id: selection, source, label: "Cap" }],
  });
  const args = {
    request: crypto.randomUUID(),
    source,
    other,
    mode: "merge",
    selection,
  };
  const create = async () =>
    client.callTool({ name: "create_local_branch", arguments: args });
  decide(db, source, {
    state: "reusable",
    active: true,
    note: "Reuse this capture",
  });
  const ctx = await client.callTool({ name: "project_context" });
  assert.match(JSON.stringify(ctx.content), /Reuse this capture/);
  for (const [name, input] of [
    [
      "save_selection",
      {
        id: source,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 0, y: 1 },
        ],
        outside: true,
        label: "Background",
      },
    ],
    ["compare_pixels", { id: source, other }],
    ["export_revision", { id: other }],
    ["create_local_branch", { ...args, preview: true }],
  ] as const) {
    const result = await client.callTool({ name, arguments: input });
    assert.ok(!result.isError, JSON.stringify(result.content));
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM revision").get()!.n, 2);
  const initial = await create();
  assert.ok(!initial.isError, JSON.stringify(initial.content));
  assert.deepEqual(
    (await create()).structuredContent,
    initial.structuredContent,
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM revision").get()!.n, 3);
  const mismatch = await client.callTool({
    name: "create_local_branch",
    arguments: { ...args, mode: "place" },
  });
  assert.ok(mismatch.isError);
});
