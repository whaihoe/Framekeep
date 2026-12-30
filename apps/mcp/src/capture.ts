import { library } from "../../../packages/storage/src/library.ts";
import { chromium } from "playwright-core";
import { z } from "zod";
import {
  openProject,
  addImage,
} from "../../../packages/storage/src/project.ts";

const [address, w, h, wait, scroll, workspace] = process.argv.slice(2);
const url = new URL(address);
if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
  throw Error("Provide a web address without credentials.");
const size = z.coerce.number().int().min(200).max(4000);
const width = size.parse(w ?? 1440),
  height = size.parse(h ?? 900);
const delay = z.coerce
  .number()
  .int()
  .min(0)
  .max(30000)
  .parse(wait ?? 2500);
const top = z.coerce
  .number()
  .int()
  .min(0)
  .max(100000)
  .parse(scroll ?? 0);
const deviceScaleFactor = width * height <= 4000000 ? 2 : 1;
const executablePath = process.env.FRAMEKEEP_BROWSER;
const browser = await chromium.launch(
  executablePath
    ? { executablePath }
    : { channel: process.platform === "win32" ? "msedge" : "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor,
    acceptDownloads: false,
    reducedMotion:
      process.env.FRAMEKEEP_REDUCED_MOTION === "1" ? "reduce" : "no-preference",
    isMobile: width < 600,
    hasTouch: width < 600,
  });
  const response = await page.goto(url.href, {
    waitUntil: "load",
    timeout: 45000,
  });
  if (!response?.ok())
    throw Error("Page failed to load. Check the URL and access.");
  await page.evaluate(async (y) => {
    await document.fonts.ready;
    window.scrollTo({ top: y, behavior: "instant" });
  }, top);
  await page.waitForTimeout(delay);
  const bytes = await page.screenshot({
    type: "png",
    caret: "hide",
    timeout: 15000,
  });
  const catalog = library(openProject());
  const db = catalog.get(workspace);
  try {
    const existing = db
      .prepare(
        "SELECT id FROM revision JOIN image_data ON asset_id=image_id LEFT JOIN editor ON revision_id=id WHERE original=? AND coalesce(archived,0)=0 AND NOT EXISTS(SELECT 1 FROM settings WHERE name='next:'||id) LIMIT 1",
      )
      .get(bytes);
    const id =
      existing?.id ??
      (await addImage(
        db,
        url.hostname + " · " + width + " × " + height,
        bytes,
      ));
    console.log(JSON.stringify({ id, width, height, deviceScaleFactor }));
  } finally {
    catalog.close();
  }
} finally {
  await browser.close();
}
