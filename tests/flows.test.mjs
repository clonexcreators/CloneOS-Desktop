import test from "node:test";
import assert from "node:assert/strict";
import { matchIntent } from "../src/intent.js";
import { customWorkflow, imageWorkflow } from "../src/workflow.js";
test("spoken commands are scoped to visible actions", () => {
  assert.equal(matchIntent("Please, take the shot!", ["capture"]), "capture");
  assert.equal(matchIntent("Take the shot", ["save"]), null);
  assert.equal(matchIntent("Same shot again", ["same"]), "same");
});
test("image graph uses the selected portrait and model", () => {
  const graph = imageWorkflow("example", "cinematic", 42);
  assert.equal(graph[1].inputs.ckpt_name, "example");
  assert.equal(graph[2].inputs.image, "CLONEOS_PORTRAIT");
  assert.equal(graph[6].inputs.seed, 42);
  assert.deepEqual(graph[8].inputs.images, ["7", 0]);
});
test("custom workflow preserves the supplied graph and requires a portrait", () => {
  const input = {
    a: { class_type: "LoadImage", inputs: { image: "CLONEOS_PORTRAIT" } },
    b: { class_type: "CLIPTextEncode", inputs: { text: "CLONEOS_PROMPT" } },
  };
  assert.equal(customWorkflow(input, "wave").b.inputs.text, "wave");
  assert.equal(input.b.inputs.text, "CLONEOS_PROMPT");
  assert.throws(() => customWorkflow({ nodes: [] }, "x"));
});
