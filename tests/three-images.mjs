import sharp from "sharp";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
const dir = mkdtempSync(resolve(tmpdir(), "framekeep-browser-"));
const file = resolve(dir, "test.sqlite");
process.env.FRAMEKEEP_PROJECT_FILE = file;
const client = new Client({ name: "smoke", version: "1" });
mkdirSync(resolve(dir, "generated_images"));
const server = await createServer({ root: "apps/web", server: { port: 5368 } });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.FRAMEKEEP_BROWSER,
});
let page;
try {
  const ctx = await browser.newContext();
  page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => console.log(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  const url = server.resolvedUrls.local[0];
  await page.goto(url);
  await page.waitForSelector(".empty");

  const fixture = async (name, background) => ({
    name,
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 640, height: 480, channels: 4, background },
    })
      .png()
      .toBuffer(),
  });
  await page
    .locator("input[type=file]")
    .setInputFiles([
      await fixture("Rose.png", "#d16847"),
      await fixture("Ocean.png", "#2c6497"),
      await fixture("Light.png", "#f5db7c"),
    ]);
  await page.waitForSelector(".card-edit");
  await page.getByLabel("Generation engine").selectOption("codex");
  const click = async (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const port = async (i, name) =>
    page
      .locator(".react-flow__node")
      .nth(i)
      .locator(".react-flow__handle." + name)
      .boundingBox();
  const start = await port(0, "source"),
    end = await port(1, "target");

  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, {
    steps: 16,
  });
  await page.mouse.up();

  await page.waitForSelector(".pendingShot");
  await page.waitForTimeout(400);
  const drag = async (a, b) => {
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 18 });
    await page.mouse.up();
  };
  await drag(
    await port(2, "source"),
    await page.locator(".pendingShot .target").boundingBox(),
  );
  await page.getByText(/3 linked images/).waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.equal(await page.locator(".react-flow__edge").count(), 3);
  const prompt = page.getByLabel("Child prompt");
  await prompt.fill(
    "@image one I like the background @image 2 I like the monitor @image3 I like the lighting",
  );
  await prompt.press("Enter");
  await page.getByText("Queued for Codex").waitFor();
  await page.reload();
  await page.getByText("Queued for Codex").waitFor();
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
  const pickup = async () =>
    (
      await client.callTool({
        name: "get_codex_request",
        arguments: { folder: "Local project" },
      })
    ).content;
  const out = await pickup();
  const meta = JSON.parse(out[0].text);
  assert.equal(meta.workspace, "default");
  assert.ok(meta.request);
  assert.equal(out.length, 7);
  for (const [i, part] of ["background", "monitor", "lighting"].entries()) {
    const guide = JSON.parse(out[1 + i * 2].text);
    assert.equal(guide.slot, i + 1);
    assert.ok(guide.guide.includes(part));
    assert.equal(out[2 + i * 2].type, "image");
  }
  writeFileSync(
    resolve(dir, "generated_images", "fixture.png"),
    (await fixture("fixture.png", "green")).buffer,
  );
  const result = await client.callTool({
    name: "publish_codex_image",
    arguments: {
      file: "fixture.png",
      title: "Result",
      workspace: meta.workspace,
      request: meta.request,
    },
  });
  assert.ok(!result.isError);
  assert.equal(JSON.parse((await pickup())[0].text).status, "empty");
  await page.locator("strong[title=Result]").waitFor();
  await page.locator(".pendingShot").waitFor({ state: "detached" });
  await page.reload();
  await page.locator(".react-flow__edge").nth(2).waitFor({ state: "attached" });
  assert.equal(await page.locator(".react-flow__edge").count(), 3);
  console.log("Drag, queue, reload, MCP pickup and fixture publication passed");
  const cards = page.locator(".react-flow__node img");
  for (const i of [0, 1, 2]) {
    await cards.nth(i).click({ modifiers: ["Shift"] });
    await page.waitForTimeout(350);
  }
  await page.getByText(/3 linked images/).waitFor();
  await click("Clear shot");
  await prompt.fill("@oce");
  await prompt.press("Enter");
  await page.getByText(/1 linked image/).waitFor();
  assert.equal(await prompt.inputValue(), "@1 ");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await prompt.fill("@");
  await cards.nth(2).click();
  assert.equal(await prompt.inputValue(), "@2 ");
  await click("Keep screen @2 local");
  assert.equal(
    await page
      .getByRole("button", { name: "Keep screen @2 local" })
      .getAttribute("aria-pressed"),
    "true",
  );
  console.log("Shift selection and inline mention passed");
} finally {
  await client.close();
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
