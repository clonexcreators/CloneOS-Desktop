export function imageWorkflow(model, prompt, seed) {
  return {
    1: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: model } },
    2: { class_type: "LoadImage", inputs: { image: "CLONEOS_PORTRAIT" } },
    3: {
      class_type: "CLIPTextEncode",
      inputs: { clip: ["1", 1], text: prompt },
    },
    4: {
      class_type: "CLIPTextEncode",
      inputs: {
        clip: ["1", 1],
        text: "distorted features, duplicates, watermark",
      },
    },
    5: { class_type: "VAEEncode", inputs: { pixels: ["2", 0], vae: ["1", 2] } },
    6: {
      class_type: "KSampler",
      inputs: {
        model: ["1", 0],
        positive: ["3", 0],
        negative: ["4", 0],
        latent_image: ["5", 0],
        seed,
        steps: 20,
        cfg: 6,
        sampler_name: "euler",
        scheduler: "normal",
        denoise: 0.52,
      },
    },
    7: {
      class_type: "VAEDecode",
      inputs: { samples: ["6", 0], vae: ["1", 2] },
    },
    8: {
      class_type: "SaveImage",
      inputs: { images: ["7", 0], filename_prefix: "CloneOS" },
    },
  };
}
export function customWorkflow(graph, prompt) {
  if (!graph || typeof graph !== "object" || Array.isArray(graph))
    throw Error("Choose a workflow exported from ComfyUI in API format.");
  const copy = structuredClone(graph);
  const nodes = Object.values(copy);
  if (
    !nodes.some(
      (n) =>
        n?.class_type === "LoadImage" && n.inputs?.image === "CLONEOS_PORTRAIT",
    )
  )
    throw Error(
      "The workflow needs a LoadImage node with image set to CLONEOS_PORTRAIT.",
    );
  for (const n of nodes)
    if (n?.inputs?.text === "CLONEOS_PROMPT") n.inputs.text = prompt;
  return copy;
}
export const mossPreset = "MOSS Image";
export function mossWorkflow(prompt, seed) {
  return {
    1: {
      class_type: "UNETLoader",
      inputs: {
        unet_name: "moss_image_base_bf16.safetensors",
        weight_dtype: "default",
      },
    },
    2: { class_type: "LoadImage", inputs: { image: "CLONEOS_PORTRAIT" } },
    3: {
      class_type: "ImageScale",
      inputs: {
        image: ["2", 0],
        upscale_method: "lanczos",
        width: 640,
        height: 800,
        crop: "center",
      },
    },
    4: {
      class_type: "CLIPTextEncode",
      inputs: { text: prompt, clip: ["19", 0] },
    },
    5: { class_type: "CLIPTextEncode", inputs: { text: "", clip: ["19", 0] } },
    6: {
      class_type: "VAEEncode",
      inputs: { pixels: ["3", 0], vae: ["20", 0] },
    },
    13: {
      class_type: "SkipLayerGuidanceDiTSimple",
      inputs: {
        double_layers: "",
        single_layers: "22",
        start_percent: 0,
        end_percent: 1,
        model: ["15", 0],
      },
    },
    15: {
      class_type: "ModelSamplingAuraFlow",
      inputs: { shift: 5, model: ["1", 0] },
    },
    16: {
      class_type: "KSampler",
      inputs: {
        seed,
        steps: 20,
        cfg: 3,
        sampler_name: "euler",
        scheduler: "sgm_uniform",
        denoise: 0.55,
        model: ["13", 0],
        positive: ["4", 0],
        negative: ["5", 0],
        latent_image: ["6", 0],
      },
    },
    17: {
      class_type: "VAEDecode",
      inputs: { samples: ["16", 0], vae: ["20", 0] },
    },
    18: {
      class_type: "SaveImage",
      inputs: { images: ["17", 0], filename_prefix: "CloneOS" },
    },
    19: {
      class_type: "CLIPLoader",
      inputs: {
        clip_name: "qwen3.5_9b_int8_convrot.safetensors",
        type: "moss_image",
        device: "cpu",
      },
    },
    20: {
      class_type: "VAELoader",
      inputs: { vae_name: "flux2-vae_small.safetensors" },
    },
  };
}
