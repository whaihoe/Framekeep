import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  openProject,
  list,
  addImage,
} from "../packages/storage/src/project.ts";
import { source, decode } from "../packages/storage/src/render.ts";
import { simulator } from "./localSimulator.ts";
import {
  startLocal,
  activeLocal,
  pollLocal,
  inspectLocal,
} from "../apps/api/src/projects/local.ts";
test("ComfyUI passes ordered guides, withholds screens and publishes once after recovery", async (t) => {
  const { state, port, close } = await simulator();
  const db = openProject(":memory:");
  t.after(() => {
    db.close();
    close();
  });
  const ids = [];
  for (const background of ["red", "green", "yellow"])
    ids.push(
      await addImage(
        db,
        background,
        await sharp({
          create: { width: 64, height: 64, channels: 4, background },
        })
          .png()
          .toBuffer(),
      ),
    );
  const request = randomUUID();
  const position = { x: 141, y: 420 };
  const data = {
    request,
    port,
    prompt: "@3 rim light @2 screen @1 desk",
    size: "portfolio",
    position,
    references: ids
      .map((id, i) => ({ id, slot: i + 1, role: i === 1 ? "Screen" : "Guide" }))
      .reverse(),
  };
  await startLocal(db, "", data);
  assert.equal(activeLocal(db).request, request);
  assert.equal(state.uploads.length, 2);
  const nodes = state.posts[0].prompt;
  assert.match(
    nodes[4].inputs.text,
    /image 2 rim light blank display .* image 1 desk/,
  );
  assert.equal(nodes[20].inputs.image, state.uploads[0]);
  assert.equal(nodes[24].inputs.image, state.uploads[1]);
  assert.deepEqual(nodes[6].inputs.positive, ["26", 0]);
  assert.equal(nodes[10].inputs.width, 1024);
  assert.equal(nodes[10].inputs.height, 720);
  await startLocal(db, "", data);
  await assert.rejects(
    startLocal(db, "", { ...data, request: randomUUID() }),
    /already active/,
  );
  assert.equal(state.posts.length, 1);
  assert.equal((await pollLocal(db, request)).status, "queued");
  state.phase = "rendering";
  assert.equal((await pollLocal(db, request)).status, "rendering");
  state.phase = "done";
  const [a, b] = await Promise.all([
    pollLocal(db, request),
    pollLocal(db, request),
  ]);
  assert.ok(a.child);
  assert.equal(a.child, b.child);
  assert.equal(list(db).length, 4);
  assert.deepEqual(list(db)[3].position, position);
  assert.deepEqual(list(db)[3].references, ids);
  assert.deepEqual(activeLocal(db), {});
  const mask = Buffer.alloc(64 * 64 * 4);
  mask[3] = 255;
  const edit = {
    mask: (
      await sharp(mask, { raw: { width: 64, height: 64, channels: 4 } })
        .png()
        .toBuffer()
    ).toString("base64"),
    mode: "ai",
    prompt: "Blue",
    label: "",
    other: "",
    scale: 100,
    angle: 0,
    x: 0,
    y: 0,
  };
  const next = randomUUID();
  await startLocal(db, ids[0], { request: next, port, prompt: "Blue", edit });
  const result = await pollLocal(db, next);
  assert.deepEqual(list(db)[4].parents, [ids[0]]);
  const frame = await decode(source(db, String(result.child)).bytes);
  assert.deepEqual(
    [...frame.rgba.slice(0, 8)],
    [255, 0, 0, 255, 0, 0, 255, 255],
  );
});
test("Missing nodes, cancellation, lost responses and rejection never trigger a second submission", async (t) => {
  const { state, port, close } = await simulator();
  const db = openProject(":memory:");
  t.after(() => {
    db.close();
    close();
  });
  const run = (request: string) =>
    startLocal(db, "", { request, prompt: "A room", port });
  const id = randomUUID();
  state.phase = "lost";
  await run(id);
  assert.equal((await pollLocal(db, id)).status, "unknown");
  await run(id);
  assert.equal(state.posts.length, 1);
  assert.equal((await pollLocal(db, id, true)).status, "cancelled");
  assert.equal(state.cancel, id);
  state.phase = "done";
  assert.equal((await pollLocal(db, id)).status, "cancelled");
  assert.equal(list(db).length, 0);
  state.phase = "reject";
  await assert.rejects(run(randomUUID()), /rejected/);
  state.phase = "failed";
  const next = randomUUID();
  await run(next);
  assert.equal((await pollLocal(db, next)).status, "failed");
  delete state.info.ReferenceLatent;
  await assert.rejects(inspectLocal(port), /Missing ReferenceLatent/);
  await assert.rejects(inspectLocal(80));
});
