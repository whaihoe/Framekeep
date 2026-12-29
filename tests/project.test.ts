import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import { createServer } from "node:http";
import { once } from "node:events";
import {
  openProject,
  list,
  preview,
  addImage,
  maxBytes,
  InvalidImage,
} from "../packages/storage/src/project.ts";
import { projectApi } from "../apps/api/src/projects/http.ts";

test("two same-name sources survive a restart with independent positions and original bytes", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "framekeep-"));
  const file = join(dir, "test.sqlite");
  let db = openProject(file);
  const server = createServer((req, res) => {
    void projectApi(db, req, res);
  });
  t.after(() => {
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin =
    "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const url = origin + "/?name=proof.png";
  const upload = (body: Buffer<ArrayBuffer>, from = origin) =>
    fetch(url, {
      method: "POST",
      headers: { origin: from, "content-type": "image/png" },
      body,
    });
  const original = Buffer.from(
    await sharp({
      create: { width: 800, height: 10, channels: 4, background: "red" },
    })
      .png()
      .toBuffer(),
  );
  assert.equal((await upload(original, "https://example.org")).status, 403);
  assert.equal((await upload(original.subarray(0, 40))).status, 400);
  const [one, two] = await Promise.all([
    upload(original).then((r) => r.text()),
    upload(original).then((r) => r.text()),
  ]);
  assert.notEqual(one, two);
  const reader = openProject(file, true);
  try {
    const response = await fetch(origin + "/" + one, {
      method: "PATCH",
      headers: { origin, "content-type": "application/json" },
      body: '{"x":-3.5,"y":210}',
    });
    assert.equal(response.status, 204);
    assert.equal(list(reader).length, 2);
    assert.equal((await sharp(preview(reader, one)).metadata()).width, 640);
  } finally {
    reader.close();
  }
  db.close();
  db = openProject(file);
  assert.deepEqual(list(db).find((r) => r.id === one)?.position, {
    x: -3.5,
    y: 210,
  });
  assert.equal(list(db).find((r) => r.id === two)?.position.y, 0);
  assert.deepEqual(
    Buffer.from(
      db.prepare("SELECT original FROM image_data WHERE asset_id=?").get(one)!
        .original as Uint8Array,
    ),
    original,
  );
});
test("rejects excessive bytes, excessive pixels and disguised formats before insertion", async () => {
  const db = openProject(":memory:");
  try {
    const img = sharp({
      create: { width: 4001, height: 4000, channels: 3, background: "white" },
    });
    for (const bytes of [
      Buffer.alloc(maxBytes + 1),
      Buffer.concat([Buffer.alloc(12), Buffer.from("acTL"), Buffer.alloc(4)]),
      await img.png().toBuffer(),
      await img.resize(2).jpeg().toBuffer(),
    ]) {
      await assert.rejects(addImage(db, "x", bytes), InvalidImage);
    }
    assert.deepEqual(list(db), []);
  } finally {
    db.close();
  }
});
