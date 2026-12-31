import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  openProject,
  addImage,
  list,
} from "../packages/storage/src/project.ts";
import { restore } from "../packages/pixels/src/locks.ts";
import {
  commitEdit,
  decode,
  source,
  render,
  type Edit,
} from "../packages/storage/src/render.ts";
import { Assistant } from "../apps/api/src/projects/assistant.ts";
import { Renderer } from "../apps/api/src/projects/ideogram.ts";
import { generate } from "../apps/api/src/projects/comfy.ts";

const png = (rgba: number[]) =>
  sharp(Buffer.from(rgba), {
    raw: { width: rgba.length / 4, height: 1, channels: 4 },
  })
    .png()
    .toBuffer();
const mask = async (...alpha: number[]) =>
  (await png(alpha.flatMap((a) => [12, 145, 90, a]))).toString("base64");
async function fixture() {
  const db = openProject(":memory:");
  const left = await png([
    37, 129, 231, 0, 70, 140, 15, 1, 0, 0, 0, 255, 2, 3, 4, 255,
  ]);
  const right = await png([
    40, 25, 101, 255, 20, 40, 230, 255, 4, 6, 7, 255, 102, 32, 8, 255,
  ]);
  const a = await addImage(db, "A", left);
  const b = await addImage(db, "B", right);
  const edit: Edit = {
    mode: "merge",
    label: "label",
    mask: await mask(255, 255, 0, 0),
    other: b,
    prompt: "Winter street",
    scale: 100,
    x: 50,
    y: 50,
    angle: 0,
  };
  return { db, a, b, left, right, edit };
}
test("two-source masks require an overlap choice and preserve even invisible RGB on export", async (t) => {
  const { db, a, b, edit, left } = await fixture();
  t.after(() => db.close());
  edit.second = await mask(0, 255, 255, 0);
  await assert.rejects(render(db, a, edit), /overlap/);
  assert.equal(list(db).length, 2);
  const { child, count } = await commitEdit(db, a, {
    ...edit,
    priority: "first",
  });
  assert.equal(count, 3);
  assert.deepEqual(list(db).at(-1)?.parents, [a, b]);
  assert.deepEqual(
    Array.from((await decode(source(db, child).bytes)).rgba),
    [37, 129, 231, 0, 70, 140, 15, 1, 4, 6, 7, 255, 102, 32, 8, 255],
  );
  const reverse = await render(db, a, { ...edit, priority: "second" });
  assert.equal((await decode(reverse.bytes)).rgba[4], 20);
  assert.deepEqual(Buffer.from(source(db, a).bytes), left);
  await assert.rejects(
    render(db, a, { ...edit, mask: await mask(255) }),
    /match/,
  );
  await assert.rejects(render(db, a, { ...edit, mask: "" }), /Paint/);
});
test("placement clips rotated assets and retains both inputs", async (t) => {
  const { db, a, b, edit } = await fixture();
  t.after(() => db.close());
  const result = await commitEdit(db, a, {
    ...edit,
    mode: "place",
    x: 50,
    y: 50,
    angle: 90,
    mask: "",
  });
  assert.equal(result.count, 0);
  assert.deepEqual(list(db).at(-1)?.parents, [a, b]);
  assert.equal(source(db, result.child).recipe.edit.angle, 90);
});
test("packed restore handles odd offsets, arbitrary channels and ordered masks", () => {
  for (const offset of [0, 1, 4, 7]) {
    const width = 17,
      height = 9;
    const data = Uint8Array.from(
      { length: width * height * 4 + offset },
      (_, i) => (i * 23 + 15) % 256,
    ).subarray(offset);
    const base = { width, height, rgba: new Uint8Array(data.length) };
    const keep = Uint8Array.from({ length: width * height }, (_, i) =>
      i % 3 ? 255 : 0,
    );
    const copy = restore(base, [{ source: { ...base, rgba: data }, keep }]);
    for (let i = 0; i < data.length; i++)
      assert.equal(copy.rgba[i], keep[i >>> 2] ? data[i] : 0);
  }
});
test("assistant binds callback state and rejects failed streams even after text", async (t) => {
  const db = openProject(":memory:");
  t.after(() => db.close());
  const app = new Assistant();
  const url = new URL(app.begin(db, "http://127.0.0.1:5173"));
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  await assert.rejects(
    app.finish(
      new URL("http://127.0.0.1:5173/api/images/callback?state=wrong"),
    ),
    /expired/,
  );

  assert.match(url.searchParams.get("ext_agent_host_id")!, /^urn:uuid:/);
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  let outcome = "response.completed",
    calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(String(url), "https://api.openai.com/v1/responses");
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer fixture",
    );
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.stream, true);
    assert.equal(body.input[0].content.length, 1);
    if (outcome === "limit") return Response.json({}, { status: 429 });
    return new Response(
      'data: {"type":"response.output_text.delta","delta":"hello"}\n\ndata: ' +
        JSON.stringify({ type: outcome }) +
        "\n\n",
      { headers: { "content-type": "text/event-stream" } },
    );
  };
  await assert.rejects(app.assist("test", "demo"), /Connect/);
  app.account = {
    token: "fixture",
    expiry: Date.now() + 100000,
    refresh: "",
    client: "test",
    sub: "fake",
  };
  app.models = ["demo"];
  await assert.rejects(app.assist("test", "wrong"), /Connect/);
  assert.equal(calls, 0);
  assert.equal(await app.assist("test", "demo", undefined, true), "hello");
  outcome = "response.failed";
  await assert.rejects(app.assist("test", "demo"), /stopped/);
  outcome = "limit";
  await assert.rejects(app.assist("test", "demo"), /usage limit/);
  assert.equal(calls, 3);
  await app.disconnect();
  await assert.rejects(app.assist("test", "demo"), /Connect/);
});
test("Ideogram quotes bind prompt and key, submit once and restore protected channels on poll", async (t) => {
  const { db, a, edit, right } = await fixture();
  const render = new Renderer();
  render.connect("dummy");
  edit.mode = "ai";
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    db.close();
  });
  let paid = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("dry_run"))
      return Response.json({ usd_micros: 120000, credit_millis: 12000 });
    if (String(url).includes("precise-edit")) {
      paid++;
      const mask = (init!.body as FormData).get("mask") as Blob;
      assert.deepEqual(
        Array.from(
          await sharp(Buffer.from(await mask.arrayBuffer()))
            .greyscale()
            .raw()
            .toBuffer(),
        ),
        [255, 255, 0, 0],
      );
      return Response.json({ generation_id: "fake" });
    }
    if (String(url).includes("generations"))
      return Response.json({
        status: "completed",
        data: [{ url: "https://ideogram.ai/result.png" }],
      });
    return new Response(new Uint8Array(right));
  };
  const old = await render.propose(db, a, edit);
  render.connect("other");
  await assert.rejects(render.propose(db, a, edit, old.approval), /Quote/);
  const quote = await render.propose(db, a, edit);
  assert.equal(quote.credits, 12);
  await assert.rejects(
    render.propose(db, a, { ...edit, prompt: "changed" }, quote.approval),
    /Quote/,
  );
  const { job } = await render.propose(db, a, edit, quote.approval);
  await assert.rejects(render.propose(db, a, edit, quote.approval), /Quote/);
  const done = await render.poll(db, a, job!);
  assert.equal((await render.poll(db, a, job!)).child, done.child);
  assert.equal(paid, 1);
  assert.equal(list(db).length, 3);
  assert.deepEqual(list(db).at(-1)!.parents, [a]);
});
test("uncertain Ideogram receipt cannot be silently resubmitted", async (t) => {
  const { db, a, edit } = await fixture();
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    db.close();
  });
  edit.mode = "ai";
  const renderer = new Renderer();
  renderer.connect("test");
  globalThis.fetch = async () => Response.json({ usd_micros: 50000 });
  const { approval } = await renderer.propose(db, a, edit);
  globalThis.fetch = async () => {
    throw Error("timeout");
  };
  await assert.rejects(renderer.propose(db, a, edit, approval), /unconfirmed/);
  await assert.rejects(renderer.propose(db, a, edit, approval), /Quote/);
  assert.equal(
    db.prepare("SELECT state FROM submission").get()!.state,
    "sending",
  );
});
test("Comfy generation requires confirmation, never stores the key and deduplicates completed requests", async (t) => {
  const { db, right } = await fixture();
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    db.close();
  });
  const data = {
    key: "dummy-secret",
    prompt: "Rose",
    request: crypto.randomUUID(),
    confirmed: true,
  };
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    assert.equal(
      (init!.headers as Record<string, string>)["Idempotency-Key"],
      data.request,
    );
    return Response.json({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { data: right.toString("base64") } }],
          },
        },
      ],
    });
  };
  await assert.rejects(generate(db, { ...data, confirmed: false }));
  const result = await generate(db, data);
  assert.equal((await generate(db, data)).child, result.child);
  assert.equal(calls, 1);
  assert.ok(
    !JSON.stringify(db.prepare("SELECT * FROM job").all()).includes(
      "dummy-secret",
    ),
  );
});

test("upgrade from an imported version 2 project preserves the original and enables drafts", async (t) => {
  const dbFile = join(
    mkdtempSync(join(tmpdir(), "framekeep-upgrade-")),
    "before.sqlite",
  );
  const old = new DatabaseSync(dbFile);
  for (const migration of ["001-workspace.sql", "002-images.sql"])
    old.exec(readFileSync("packages/storage/migrations/" + migration, "utf8"));
  const bytes = await png([9, 4, 27, 0]);
  const id = await addImage(old, "test", bytes);
  old.close();
  const db = openProject(dbFile);
  t.after(() => {
    db.close();
    rmSync(dirname(dbFile), { recursive: true, force: true });
  });
  assert.deepEqual(Buffer.from(source(db, id).bytes), bytes);
  assert.equal(list(db, true).length, 1);
  db.prepare("INSERT INTO editor(revision_id,draft) VALUES (?,?)").run(
    id,
    "{}",
  );
  assert.equal(db.prepare("PRAGMA user_version").get()!.user_version, 6);
});
test("oriented PNG locks apply on the displayed grid", async (t) => {
  const { db, b, edit } = await fixture();
  t.after(() => db.close());
  const png = await sharp(Buffer.from([29, 47, 60, 255, 1, 2, 3, 255]), {
    raw: { width: 2, height: 1, channels: 4 },
  })
    .withMetadata({ orientation: 6 })
    .png()
    .toBuffer();
  const id = await addImage(db, "rotated", png);
  const frame = await decode(png);
  assert.equal(frame.width, 1);
  assert.equal(frame.height, 2);
  const alpha = await sharp(Buffer.from([0, 0, 0, 255, 0, 0, 0, 0]), {
    raw: { width: 1, height: 2, channels: 4 },
  })
    .png()
    .toBuffer();
  const result = await render(db, id, {
    ...edit,
    other: b,
    mask: alpha.toString("base64"),
  });
  assert.equal(result.count, 1);
  assert.deepEqual(
    (await decode(result.bytes)).rgba.slice(0, 4),
    frame.rgba.slice(0, 4),
  );
});
test("Ideogram rejects missing credentials and separates insufficient credits from uncertain delivery", async (t) => {
  const { db, a, edit } = await fixture();
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    db.close();
  });
  edit.mode = "ai";
  const provider = new Renderer();
  await assert.rejects(provider.propose(db, a, edit), /key/);
  provider.connect("dummy");
  globalThis.fetch = async () => Response.json({ usd_micros: 10000 });
  const offer = await provider.propose(db, a, edit);
  globalThis.fetch = async () => new Response(null, { status: 402 });
  await assert.rejects(
    provider.propose(db, a, edit, offer.approval),
    /declined/,
  );
  assert.equal(
    db.prepare("SELECT state FROM submission").get()!.state,
    "failed",
  );
});
