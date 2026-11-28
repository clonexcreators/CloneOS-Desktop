import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const cdp = process.env.CLONEOS_CDP;
const browser = cdp
  ? await chromium.connectOverCDP(cdp)
  : await chromium.launch({
      channel: process.platform === "win32" ? "msedge" : "chrome",
      headless: true,
    });
try {
  const page = cdp
    ? browser.contexts()[0].pages()[0]
    : await browser.newPage({ viewport: { width: 1180, height: 760 } });
  const faults = [];
  page.on("pageerror", (e) => faults.push(e.message));
  await fs.mkdir("reports", { recursive: true });
  if (!cdp) await page.goto(process.env.CLONEOS_URL || "http://127.0.0.1:1420");
  await page.getByRole("heading", { name: "Welcome to Clone OS." }).waitFor();
  await page.screenshot({ path: "reports/welcome.png" });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Try the guide").click();
  await button("Take the shot").click();
  let first = await page.locator(".stage-review").getAttribute("src");
  assert.match(first, /^data:image\/png;base64,/);
  if (!cdp) {
    const wait = page.waitForEvent("download");
    await button("Save portrait").click();
    const dl = await wait;
    assert.match(dl.suggestedFilename(), /\.png$/);
  }
  await button("Retake").click();
  await button("Give me a wave").click();
  await button("Take the shot").click();
  assert.notEqual(
    await page.locator(".stage-review").getAttribute("src"),
    first,
  );
  await button("Compare portraits").click();
  assert.equal(await page.locator(".compare img").count(), 2);
  await button("Back").click();
  await button("Explore modules").click();
  await page.getByRole("button", { name: /^Wardrobe & Studio/ }).click();
  await page
    .getByText("The Phoenix guide keeps her signature look.", { exact: false })
    .waitFor();
  await button("Modules").click();
  await page.getByRole("button", { name: /^Broadcast/ }).click();
  await button("Open clean stage").click();
  assert.equal(await page.locator("body.clean").count(), 1);
  await page.keyboard.press("Escape");
  await button("Modules").click();
  await page.getByRole("button", { name: /^Creator Studio/ }).click();
  await page.locator("#prompt").fill("Gallery portrait");
  await button("Modules").click();
  await page.getByRole("button", { name: /^Companion/ }).click();
  await button("Modules").click();
  await button("Return to portrait studio").click();
  console.log(
    "Passed guest entry, two poses, PNG capture, comparison, module navigation, clean stage and return.",
  );
  assert.deepEqual(faults, []);
} finally {
  await browser.close();
}
