import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { openProject, addImage } from "../packages/storage/src/project.ts";
import { parseOutline, polygonMask } from "../packages/storage/src/outline.ts";
test("outline selection is bounded, invertible and local", async (t) => {
  const db = openProject(":memory:");
  t.after(() => db.close());
  const id = await addImage(
    db,
    "sample",
    await sharp({
      create: { width: 40, height: 30, channels: 3, background: "red" },
    })
      .png()
      .toBuffer(),
  );
  const outline = parseOutline('[{"x":0,"y":0},{"x":1,"y":0},{"x":0,"y":1}]');
  const alpha = async (outside: boolean) =>
    sharp(Buffer.from(await polygonMask(db, id, outline, outside), "base64"))
      .extractChannel("alpha")
      .raw()
      .toBuffer();
  const inside = await alpha(false),
    inverse = await alpha(true);
  assert.equal(inside[0], 255);
  assert.equal(inside.at(-1), 0);
  assert.equal(inverse[0], 0);
  assert.throws(() => parseOutline("[]"));
  assert.throws(() => parseOutline("injected text"));
});
