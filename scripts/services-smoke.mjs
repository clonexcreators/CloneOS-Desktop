// Run against an isolated desktop QA session with local ComfyUI and Ollama installed.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.connectOverCDP(process.env.CLONEOS_CDP);
try {
  const p = browser.contexts()[0].pages()[0];
  const action = (id) =>
    p.locator('[data-do="' + id + '"]').click({ timeout: 15000 });
  await p.reload();
  await action("guest");
  await action("capture");
  await action("modules");
  await action("companion");
  await action("models");
  await p.locator("#model").waitFor();
  const model = await p.locator("#model").inputValue();
  await p.locator("#message").fill("Introduce yourself in one short sentence.");
  await action("send");
  await p.waitForFunction(
    () =>
      document.querySelectorAll(".chatlog p").length === 2 ||
      (!document.querySelector(".panel button:disabled") &&
        document.querySelector(".status").textContent.length > 0),
    {},
    { timeout: 150000 },
  );
  assert.equal(
    await p.locator(".chatlog p").count(),
    2,
    await p.locator(".status").textContent(),
  );
  console.log("Received a Companion reply through " + model);
  await action("modules");
  await action("creator");
  await action("checkpoints");
  await p.locator("#checkpoint").waitFor({ timeout: 30000 });
  console.log("Discovered " + (await p.locator("#checkpoint").inputValue()));
  await p
    .locator("#prompt")
    .fill(
      "Studio portrait of a blue-haired fashion avatar, soft rose and teal lighting, keep her features and costume.",
    );
  await action("generate");
  await p.waitForFunction(
    () =>
      document.querySelector("[data-do^=output-]") ||
      (/failed|unavailable|declined|HTTP|unreachable|could not/i.test(
        document.querySelector(".status").textContent,
      ) &&
        !document.querySelector(".panel button:disabled")),
    {},
    { timeout: 900000 },
  );
  assert.ok(
    await p.locator("[data-do^=output-]").count(),
    await p.locator(".status").textContent(),
  );
  console.log(
    "ComfyUI produced " +
      (await p.locator("[data-do^=output-]").first().textContent()),
  );
  const video = {
    1: { class_type: "LoadImage", inputs: { image: "CLONEOS_PORTRAIT" } },
    2: {
      class_type: "ImageScale",
      inputs: {
        image: ["1", 0],
        upscale_method: "area",
        width: 320,
        height: 400,
        crop: "center",
      },
    },
    3: {
      class_type: "RepeatImageBatch",
      inputs: { image: ["2", 0], amount: 4 },
    },
    4: { class_type: "CreateVideo", inputs: { images: ["3", 0], fps: 4 } },
    5: {
      class_type: "SaveVideo",
      inputs: {
        video: ["4", 0],
        filename_prefix: "CloneOS-video-proof",
        format: "mp4",
        codec: "h264",
      },
    },
  };
  await p
    .locator("#workflow")
    .setInputFiles({
      name: "clip.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(video)),
    });
  await p.getByText("Workflow ready.", { exact: true }).waitFor();
  await action("generate");
  await p.waitForFunction(
    () =>
      /\.mp4/i.test(
        document.querySelector("[data-do^=output-]")?.textContent || "",
      ) ||
      (/failed|HTTP|could not/i.test(
        document.querySelector(".status").textContent,
      ) &&
        !document.querySelector(".panel button:disabled")),
    {},
    { timeout: 120000 },
  );
  assert.match(
    await p.locator("[data-do^=output-]").first().textContent(),
    /\.mp4/i,
  );
  console.log("Custom ComfyUI workflow produced an MP4.");
} finally {
  await browser.close();
}
