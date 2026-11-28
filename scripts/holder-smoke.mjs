// Local integration fixture. All Runtime files come from the developer's V2 checkout.
import { chromium } from "@playwright/test";
import path from "node:path";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const root = path.resolve(
  process.env.CLONEX_RUNTIME_DIR || "../CloneX_Runtime",
);
const release = path.join(
  root,
  "deployment",
  "assets.clonex.wtf",
  "runtime",
  "versions",
  "2.0.0-rc.16",
);
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : "chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1180, height: 760 },
  });
  const faults = [],
    missing = [];
  if (process.env.CLONEOS_TRACE)
    page.on("request", (r) => {
      if (!/^(blob|data):/.test(r.url()))
        console.log(new URL(r.url()).pathname);
    });
  page.on("pageerror", (e) => faults.push(e.message));
  await page.route("**/__fixture/**", async (route) => {
    const rel = decodeURIComponent(
      new URL(route.request().url()).pathname.slice("/__fixture/".length),
    );
    const file = path.resolve(release, rel);
    if (!file.startsWith(release + path.sep)) return route.abort();
    try {
      await route.fulfill({ path: file });
    } catch {
      missing.push(rel);
      await route.fulfill({ status: 404, body: "missing" });
    }
  });
  await page.addInitScript(() => {
    window.isTauri = true;
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: async (cmd, args) => {
        if (cmd === "session")
          return {
            wallet: "0x1111111111111111111111111111111111111111",
            clones: [
              { token: "8307", name: "CloneX #1651", ownership: "delegated" },
            ],
          };
        if (cmd === "runtime_asset") {
          const prefix =
            "https://assets.clonex.wtf/runtime/versions/2.0.0-rc.16/";
          if (!args.url.startsWith(prefix)) throw Error("Invalid fixture path");
          const r = await fetch("/__fixture/" + args.url.slice(prefix.length));
          if (!r.ok)
            throw Error("Missing fixture " + args.url.slice(prefix.length));
          return r.arrayBuffer();
        }
        if (cmd === "plugin:event|listen") return 1;
        throw Error("Unexpected fixture command " + cmd);
      },
    };
  });
  await page.goto(process.env.CLONEOS_URL || "http://127.0.0.1:14397");
  await page.locator("[data-do=choose]").waitFor();
  await page.locator("[data-do=choose]").click();
  const waitDone = () =>
    page.waitForFunction(
      () => !document.querySelector(".panel button:disabled"),
      {},
      { timeout: 180000 },
    );
  await waitDone();
  assert.equal(
    await page.locator(".stage-label").textContent(),
    "Live stage",
    (await page.locator(".status").textContent()) + " " + missing.slice(0, 3),
  );
  await page.locator("[data-do=wave]").click();
  await waitDone();
  assert.equal(await page.locator(".status").textContent(), "");
  await page.locator("[data-do=capture]").click();
  await waitDone();
  const first = await page.locator(".stage-review").getAttribute("src");
  assert.match(first, /^data:image\/png/);
  await fs.mkdir("reports", { recursive: true });
  await page.screenshot({ path: "reports/live.png" });
  await page.locator("[data-do=modules]").click();
  await page.locator("[data-do=wardrobe]").click();
  await waitDone();
  const slots = await page.locator("#slot option").allTextContents();
  const suit = slots.find((s) => /suit/i.test(s));
  assert.ok(suit, "No tech-suit category: " + slots.join(","));
  await page.locator("#slot").selectOption(suit);
  const options = await page
    .locator("#garment option")
    .evaluateAll((opts) =>
      opts.map((o) => ({ txt: o.textContent, id: o.value })),
    );
  const alternate = options.find((o) => /dark/i.test(o.txt)) || options.at(-1);
  await page.locator("#garment").selectOption(alternate.id);
  await page.locator("[data-do=wear]").click();
  await waitDone();
  assert.equal(await page.locator(".status").textContent(), "Look applied.");
  await page.locator("[data-do=same]").click();
  await waitDone();
  assert.equal(await page.locator(".compare img").count(), 2);
  await page.screenshot({ path: "reports/wardrobe.png" });
  const drift = await page.locator(".compare img").evaluateAll(async (imgs) => {
    await Promise.all(imgs.map((i) => i.decode()));
    const patches = imgs.map((img) => {
      const c = document.createElement("canvas");
      c.width = 160;
      c.height = 200;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, 160, 200);
      return g.getImageData(18, 45, 50, 47).data;
    });
    let diff = 0;
    for (let i = 0; i < patches[0].length; i++)
      diff += Math.abs(patches[0][i] - patches[1][i]);
    return diff / patches[0].length;
  });
  assert.ok(drift < 1.5, "Face pose or framing changed: " + drift);
  assert.deepEqual(faults, []);
  console.log(
    "Passed local V2 holder fixture: delegated selection, assembly, rigged wave, PNG portrait, " +
      alternate.txt +
      ", matching shot and comparison.",
  );
} finally {
  await browser.close();
}
