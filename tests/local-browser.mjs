import { simulator } from "./localSimulator.ts";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const dir = mkdtempSync(resolve(tmpdir(), "framekeep-local-"));
process.env.FRAMEKEEP_PROJECT_FILE = resolve(dir, "test.sqlite");
const { port, state, close } = await simulator();
const server = await createServer({ root: "apps/web", server: { port: 5369 } });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.FRAMEKEEP_BROWSER,
});
const page = await browser.newPage({ viewport: { width: 1120, height: 805 } });
page.setDefaultTimeout(10000);
const button = (name) => page.getByRole("button", { name, exact: true });
page.on("pageerror", (e) => console.log(e.message));
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector(".empty");
  await button("Project brief").click();
  await page.getByLabel("Device family").selectOption("apple");
  await page.getByLabel("Art direction").fill("Soft daylight on warm stone");
  await page.getByLabel(/Original artwork/).check();
  await button("Save brief").click();
  await page.locator(".briefTrigger").filter({ hasText: "Apple" }).waitFor();
  await button("Generate").click();
  await button("Local ComfyUI").click();
  await page.getByLabel("ComfyUI port").fill(String(port));
  await button("Check connection").click();
  await page.getByText(/Models found · flux/).waitFor();
  await page.getByLabel("Scene", { exact: true }).fill("Studio");
  await button("Generate locally").click();
  await button("Cancel render").waitFor();
  await page.reload();
  await button("Cancel render").waitFor();
  assert.equal(state.posts.length, 1);
  state.phase = "done";
  await page.locator("strong[title=Studio]").waitFor();
  await page.locator(".react-flow__node img").click({ modifiers: ["Shift"] });
  await page.getByText(/1 linked image/).waitFor();
  await page.getByLabel("Child prompt").fill("@1 use the lighting");
  await page.getByLabel("Add device mockup").selectOption("Phone");
  await page
    .locator(".shotPreview summary")
    .filter({ hasText: "iPhone" })
    .click();
  await page
    .locator(".shotPreview p")
    .filter({ hasText: "Dynamic Island" })
    .waitFor();
  assert.equal(
    await page.getByLabel("Child prompt").inputValue(),
    "Phone mockup. @1 use the lighting",
  );
  await page.locator(".shotPreview summary").click();
  state.phase = "rendering";
  await page.locator(".sendShot").click();
  await page.getByText("Rendering locally…", { exact: true }).waitFor();
  assert.match(state.posts[1].prompt["4"].inputs.text, /Dynamic Island/);
  assert.match(
    state.posts[1].prompt["4"].inputs.text,
    /Soft daylight on warm stone/,
  );
  assert.match(
    state.posts[1].prompt["4"].inputs.text,
    /Do not invent lettering/,
  );
  assert.equal(state.uploads.length, 1);
  await page.waitForTimeout(450);
  const pending = await page.locator(".pendingShot").boundingBox();
  const bar = await page.locator(".composer").boundingBox();
  assert.ok(pending.y + pending.height <= bar.y);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await page.reload();
  await page.getByText("Rendering locally…", { exact: true }).waitFor();
  state.phase = "done";
  await page.locator(".card-edit").nth(1).waitFor();
  await page.locator(".pendingShot").waitFor({ state: "detached" });
  assert.equal(await page.locator(".react-flow__edge").count(), 1);
  assert.equal(state.posts.length, 2);
  await page.getByLabel("Child prompt").fill("Cancel this test");
  state.phase = "queued";
  await page.locator(".sendShot").click();
  await button("Cancel render").click();
  await page.getByText("Render cancelled.", { exact: true }).waitFor();
  assert.equal(state.cancel, state.posts.at(-1).prompt_id);
  console.log(
    "Local setup, empty project, linked render and reload recovery passed",
  );
} catch (e) {
  console.log(await page.locator("body").innerText());
  throw e;
} finally {
  await browser.close();
  await server.close();
  close();
  rmSync(dir, { recursive: true, force: true });
}
