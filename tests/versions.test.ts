import { decide, planningAssets } from "../packages/storage/src/direction.ts";
import { difference } from "../packages/storage/src/difference.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  openProject,
  list,
  addImage,
} from "../packages/storage/src/project.ts";
import { commitEdit } from "../packages/storage/src/render.ts";
import { saveVersion, reapply } from "../packages/storage/src/versions.ts";
test("A stand correction keeps its position and reuses the screenshot once", async (t) => {
  const db = openProject(":memory:");
  t.after(() => db.close());
  const image = async (background: string) =>
    addImage(
      db,
      background,
      await sharp({
        create: { width: 20, height: 20, channels: 4, background },
      })
        .png()
        .toBuffer(),
    );
  const scene = await image("red"),
    screen = await image("blue"),
    patch = await image("green");
  const edit = {
    mode: "place" as const,
    other: screen,
    x: 50,
    y: 50,
    scale: 50,
    angle: 0,
    label: "",
    mask: "",
    prompt: "",
  };
  const mockup = await commitEdit(db, scene, edit);
  decide(db, scene, { state: "approved", note: "Original", active: true });
  decide(db, screen, { state: "reusable", note: "Keep", active: false });
  const correction = await saveVersion(
    db,
    scene,
    { ...edit, other: patch },
    scene,
  );
  const plan = planningAssets(db);
  assert.equal(plan.active, correction.child);
  assert.deepEqual(
    plan.reusable.map((d) => d.id),
    [screen],
  );
  assert.equal(plan.review[0].id, correction.child);
  assert.equal(plan.review[0].sourceOfNote, scene);
  assert.equal(plan.review[0].state, "undecided");
  decide(db, correction.child, {
    state: "rejected",
    active: false,
    note: "Bad fit",
  });
  assert.equal(planningAssets(db).review.length, 0);
  const result = await reapply(db, mockup.child);
  await assert.rejects(() => reapply(db, mockup.child));
  assert.equal((await difference(db, scene, correction.child)).changed, 100);
  assert.equal((await difference(db, mockup.child, result.child)).changed, 0);
  const rows = list(db);
  assert.equal(rows.length, 6);
  assert.equal(rows[0].successor, correction.child);
  assert.deepEqual(rows[3].position, rows[5].position);
  assert.deepEqual(rows[5].parents, [correction.child, screen]);
  assert.equal(rows[3].successor, result.child);
});
