# Framekeep 0.3 · Local ComfyUI

Run Framekeep and ComfyUI on the same Mac or Windows computer. The browser talks to Framekeep, which connects to ComfyUI at 127.0.0.1. This path needs no provider key, MCP client or ChatGPT login. It never falls back to a paid renderer. A static build only runs the example.

## First run on a Mac mini

1. Install [Comfy Desktop](https://docs.comfy.org/installation/desktop/install) on Apple silicon. Start it and note the local server port in its settings. Use that port in Framekeep even if it differs from 8188.
2. Open the [FLUX.2 Klein 4B distilled template](https://docs.comfy.org/tutorials/flux/flux-2-klein) in ComfyUI. Install the diffusion model, text encoder and VAE through ComfyUI. Check the model terms before using outputs for client work. Run one small square image in ComfyUI first to check memory and device support.
3. From the Framekeep checkout with Node 24 run `npm ci` and `npm run dev`. Open the printed 127.0.0.1 address. Create an empty test folder.
4. Choose **Generate → Local ComfyUI**, set the port and click **Check connection**. This checks node and model names. It cannot verify that the weights load on your hardware. Generate a square image first. The browser remembers the engine, port and size on this origin.
5. For a child, Shift-click cards or type @ and click a source. Enter “@1 background, @2 monitor, @3 lighting” and press Enter in the bottom composer. The result arrives automatically. Use **Generate** for advanced controls such as reference crops. An image marked **Screen** stays out of the uploaded inputs. Use **Place original screen** on the result to composite the real screenshot.

## Model files

The built-in workflow uses the [official distilled edit graph](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/image_flux2_klein_image_edit_4b_distilled.json) as a reference. It uses native nodes, four Euler steps and a fresh seed per request. No custom workflow import is needed.

| ComfyUI model directory | Accepted filename |
| --- | --- |
| diffusion_models | flux-2-klein-4b.safetensors or flux-2-klein-4b-fp8.safetensors |
| text_encoders | qwen_3_4b.safetensors or qwen_3_4b_fp8_mixed.safetensors |
| vae | flux2-vae.safetensors |

If both diffusion files exist the non-FP8 filename takes precedence. The base model is a different workflow. If loading fails, check the ComfyUI console for unsupported precision or memory pressure. Try one 768 × 768 shot without guides before adding references. The app accepts up to five guides. Hardware capacity and model adherence can be lower.

## Editing, recovery and privacy

- **Edit → AI edit → Render local edit** sends a resized source and optional guide previews. With Keep selected, Framekeep restores the protected pixels from the original after rendering. This is reference-guided generation followed by local compositing. The model does not see a mask. Inspect boundaries and shadows. Without Keep, the whole image can change.
- New shots support 768 × 768, 1024 × 720 and 720 × 1024. Edits fit the source aspect ratio to a 16-pixel grid with a maximum side of 1024. Protected edits return to the source dimensions. Unmasked edits can be smaller than the original.
- One active render per folder. Reopen the folder to resume polling. If ComfyUI lost its history or the connection failed, check its queue and output directory before cancelling or starting again. Framekeep never retries a submission automatically. Cancellation stops import and asks ComfyUI to cancel only that ID. Older servers may finish the render anyway.
- Framekeep stores the recipe, prompt, seed and image in the local project. ComfyUI separately keeps uploaded inputs, output PNGs and possibly embedded workflow metadata. Keep both data directories private and outside the source tree. A screenshot marked Screen is withheld only as a guide. Using it as an edit source sends it to ComfyUI.
- Keep the service on loopback. For remote work use the Mac desktop remotely. This integration does not expose ComfyUI on the network.

## Validation

`npm run check` exercises a simulated ComfyUI HTTP server. With Chromium available, run `node --import tsx tests/local-browser.mjs` for an isolated browser walkthrough. Set FRAMEKEEP_BROWSER to a Chromium executable if needed. Neither test downloads weights or measures inference.

On actual hardware record the chip, unified memory, model files, cold and warm render times, peak memory pressure and any console errors. Compare one reference against three. Check screen legibility after placement and inspect pixel differences outside an edit. Try reload during a render and confirm that only one child appears.

## Windows test

Framekeep ran FLUX.2 Klein 4B through ComfyUI on an RTX 2060 with 6 GB of VRAM and 16 GB of system RAM. The workflow used flux-2-klein-4b-fp8.safetensors, qwen_3_4b.safetensors and flux2-vae.safetensors.

| Task | Output | Time to result |
| --- | --- | --- |
| First generation with a browser reload during the job | 768 × 768 | 16.3 s |
| Add a flower to the vase using one reference | 768 × 768 | 18.5 s |
| Combine the vase, flowers and background colour from three guides | 1024 × 720 | 21.4 s |
| Change the background with Keep enabled | 768 × 768 | 17.0 s |

The one-reference edit added two daisies when asked for one. For exact details, use Keep or place the original screenshot locally. In the background edit, all 147,456 pixels inside the central 384 × 384 selection matched the source exactly. Outside it, 442,361 pixels changed.

These are individual runs with different prompts and output sizes. GPU sampling started partway through the Keep edit and reached 3,961 MiB across all processes. The full peak is unknown. Mac mini performance remains untested.
