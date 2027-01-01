import {
  mockupDirection,
  type ShotDirection,
} from "../../../../packages/storage/src/mockup.ts";
import { Problem } from "../../../../packages/storage/src/problem.ts";
import type { Frozen } from "../../../../packages/storage/src/references.ts";

export type Models = { unet: string; clip: string; vae: string };
export type Shot = {
  kind: "local";
  artDirection?: ShotDirection;
  request: string;
  prompt: string;
  references: Frozen[];
  parent: string;
  models: Models;
  seed: number;
  width: number;
  height: number;
  port: number;
};
type Node = { class_type: string; inputs: Record<string, unknown> };
export function graph(shot: Shot, files: string[]) {
  const { width, height, models, seed, parent, references } = shot;
  const nodes: Record<string, Node> = {};
  function add(id: string, class_type: string, inputs: Node["inputs"]) {
    nodes[id] = { class_type, inputs };
    return [id, 0];
  }
  const model = add("1", "UNETLoader", {
    unet_name: models.unet,
    weight_dtype: "default",
  });
  const clip = add("2", "CLIPLoader", {
    clip_name: models.clip,
    type: "flux2",
    device: "default",
  });
  const vae = add("3", "VAELoader", { vae_name: models.vae });
  const labels = new Map<number, string>();
  let index = parent ? 1 : 0;
  for (const r of references)
    labels.set(
      r.slot,
      r.role === "Screen"
        ? "blank display (" + r.width + ":" + r.height + ")"
        : "image " + ++index,
    );
  if (index !== files.length) throw new Problem("Check local reference slots.");
  const translate = (s: string) =>
    s.replace(/@(\d+)\b/g, (_, n) => labels.get(Number(n)) ?? "");
  const text = [
    parent ? "Edit image 1. Preserve the framing and unchanged areas." : "",
    translate(shot.prompt),
    shot.artDirection?.direction ?? mockupDirection(shot.prompt, references),
    ...references.map((r) => {
      const role =
        r.role === "Screen"
          ? "Leave blank for later placement. No lettering, logos or UI."
          : r.role === "Guide"
            ? ""
            : r.role + " only.";
      return [labels.get(r.slot), role, translate(r.note)]
        .filter(Boolean)
        .join(" ");
    }),
  ]
    .filter(Boolean)
    .join("\n");
  let positive = add("4", "CLIPTextEncode", { clip, text });
  let negative = add("5", "ConditioningZeroOut", { conditioning: positive });
  for (const [i, image] of files.entries()) {
    const pixels = add(String(20 + i * 4), "LoadImage", { image });
    const latent = add(String(21 + i * 4), "VAEEncode", { pixels, vae });
    positive = add(String(22 + i * 4), "ReferenceLatent", {
      conditioning: positive,
      latent,
    });
    negative = add(String(23 + i * 4), "ReferenceLatent", {
      conditioning: negative,
      latent,
    });
  }
  const guider = add("6", "CFGGuider", { model, positive, negative, cfg: 1 });
  const noise = add("7", "RandomNoise", { noise_seed: seed });
  const sampler = add("8", "KSamplerSelect", { sampler_name: "euler" });
  const sigmas = add("9", "Flux2Scheduler", { steps: 4, width, height });
  const latent_image = add("10", "EmptyFlux2LatentImage", {
    width,
    height,
    batch_size: 1,
  });
  const samples = add("11", "SamplerCustomAdvanced", {
    noise,
    guider,
    sampler,
    sigmas,
    latent_image,
  });
  const images = add("12", "VAEDecode", { samples, vae });
  add("13", "SaveImage", {
    images,
    filename_prefix: "Framekeep_" + shot.request,
  });
  return nodes;
}

export function modelsFrom(info: Record<string, any>): Models {
  function choose(node: string, key: string, names: string[]) {
    const combo = info[node]?.input?.required?.[key];
    const available: string[] = Array.isArray(combo?.[0])
      ? combo[0]
      : (combo?.[1]?.options ?? []);
    for (const name of names) {
      const match = available.find(
        (path) => path.split(/[\\/]/).pop() === name + ".safetensors",
      );
      if (match) return match;
    }
    throw new Problem(
      "Missing " +
        names[0] +
        ".safetensors. Check the FLUX.2 Klein 4B distilled template in ComfyUI.",
    );
  }
  const models = {
    unet: choose("UNETLoader", "unet_name", [
      "flux-2-klein-4b",
      "flux-2-klein-4b-fp8",
    ]),
    clip: choose("CLIPLoader", "clip_name", [
      "qwen_3_4b",
      "qwen_3_4b_fp8_mixed",
    ]),
    vae: choose("VAELoader", "vae_name", ["flux2-vae"]),
  };
  for (const node of [
    "CLIPTextEncode",
    "ConditioningZeroOut",
    "LoadImage",
    "VAEEncode",
    "ReferenceLatent",
    "CFGGuider",
    "RandomNoise",
    "KSamplerSelect",
    "Flux2Scheduler",
    "EmptyFlux2LatentImage",
    "SamplerCustomAdvanced",
    "VAEDecode",
    "SaveImage",
  ])
    if (!info[node])
      throw new Problem(
        "Missing " + node + ". Update ComfyUI for FLUX.2 Klein.",
      );
  return models;
}
