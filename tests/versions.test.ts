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
  const correction = await saveVersion(
    db,
    scene,
    { ...edit, other: patch },
    scene,
  );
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
