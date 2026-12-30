# Implementation plan

Follow the [interface guide](design.md) at every milestone. Add directories with their first implementation and test. Keep the root limited to applications, shared code, tests, documentation and tool configuration.

| Milestone | Code location | Demonstration and exit test |
| --- | --- | --- |
| Save a real project (implemented locally) | apps/api/src/projects, packages/storage/src | Upload two PNGs, drag them and reload. Verify positions and image bytes survive a restart. Reject corrupt and oversized uploads. |
| Paint a lock | apps/web/src/Editor.tsx, packages/pixels/src | Open one image, paint Keep, undo and export. Replace the background with a fixture. Zoom, rotate the source via EXIF and verify zero changed locked channels. |
| Create a branch | apps/api/src/jobs, packages/providers/src | Run a fixture job from the UI and MCP. Show one pending image. Replay the same request and verify exactly one result. Cancel during completion and check for abandoned records. |
| Connect one model | apps/api/src/projects | Preview the exact outbound inputs. Confirm spend, regenerate and compare the protected area. Simulate rate limits, timeouts and a missing key. |
| Merge two selections | apps/web/src/Editor.tsx, packages/storage/src/render.ts | Select two revisions, resolve overlap visually and inspect both parents after reload. Test empty, full and disjoint masks. |
| Place an asset | apps/web/src/Editor.tsx | Place a transparent logo without inference. Reopen and transform it again from the original. Compare the original bytes before and after. |
| Prepare the portfolio | tests/e2e, docs | Record a short walkthrough, publish measured results and describe one failure with its fix. Add ComfyUI only when a local GPU or offline use case justifies it. |

## Evaluation protocol

Use self-made or licensed images. Start with clean geometric boundaries, hair, a translucent object, a high-contrast logo, an EXIF-rotated portrait and two overlapping selections. Run the same inputs and instruction across providers. Record model, workflow version, size, quality, seed where supported, retries and hardware.

- **Preservation** — Count pixels with any changed RGBA channel inside the final lock. Require zero for exact mode. Verify the exported PNG, including boundaries.
- **Visual quality** — Inspect the unlocked seam at full size. Blind-rate instruction fit and visible seams separately. A perfect pixel score alone can hide a poor transition.
- **Reliability** — Count duplicate revisions, failed jobs recovered after restart and double charges. Test provider disconnects between submission and acknowledgement.
- **Performance** — Report sample count, median and p95 end-to-end duration and cost per accepted result including retries. Separate cold and warm runs. Avoid publishing provider rankings before measuring them.
- **Usability** — Ask a first-time user to preserve one region and merge two sources without coaching. Record hesitation and misclicks before adding any permanent labels.

## Demo sequence

Import two PNGs. Paint and name a selection, save a merge and compare its parents. Reuse the recipe to change the second image. Place a transparent asset and inspect the exported PNG. The optional MCP editing mode can repeat a local operation. Use synthetic images to review the mask before trying a hosted edit. Live provider acceptance, cancellation and cross-device performance remain open checks.
