import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  openProject,
  list,
  InvalidImage,
} from "../packages/storage/src/project.ts";
import { importStill } from "../packages/storage/src/importStill.ts";
import { source } from "../packages/storage/src/render.ts";

test("Import reference photos as oriented stills and reuse identical arrivals", async (t) => {
  const db = openProject(":memory:");
  t.after(() => db.close());
  const sample = sharp({
    create: { width: 12, height: 8, channels: 3, background: "red" },
  });
  for (const format of ["jpeg", "webp"] as const) {
    const bytes = await sample
      .clone()
      .withMetadata({ orientation: 6 })
      .toFormat(format)
      .toBuffer();
    const save = () => importStill(db, "Photo", bytes, "image/" + format, true);
    const id = String(await save());
    assert.equal(await save(), id);
    const result = await sharp(source(db, id).bytes).metadata();
    assert.deepEqual(
      [result.format, result.width, result.height],
      ["png", 8, 12],
    );
  }
  await assert.rejects(
    importStill(db, "Bad", await sample.png().toBuffer(), "image/jpeg"),
    InvalidImage,
  );
  assert.equal(list(db).length, 2);
});
