# Framekeep guide

[Back to Framekeep](../README.md) · [Local ComfyUI](local-comfyui.md)

**Device mockups** · Name the device in your mockup prompt or Screen note. Both Codex MCP and local ComfyUI receive the same framing guidance. Mark a screenshot as Screen to keep its pixels local, then use Place original screen. Inspect the edges before exporting.

**Local workspace** · Import one or more PNGs, arrange them and reopen the project after a restart. The first successful import replaces the synthetic example on screen. The original files and canvas positions stay on this device. No model or account is required.

**Demo** · An empty workspace and the static build show a reproducible two-parent merge. Dragging the demo images is temporary. Use the local development server for editing and AI connections.

![Two source images connected to a result on the example canvas](canvas.png)

## Set a direction once per folder

Open **Brief** beside the folder name. Choose **Apple mockups** and write reusable visual preferences such as “Pale stone, natural side light, warm shadows”. With **Follow the brief** selected, the phrase “All Apple mockups” also enables Apple guidance. Save the brief. It applies to new local ComfyUI and Codex requests in that folder, including AI edits. It is separate from ChatGPT refinement and paid renderers. Keep credentials and private information out of visual notes.

- **Portfolio framing** keeps important elements inside both the cover and preview crop.
- **Original artwork** requests blank surfaces for real labels, screens and logos. Mark a guide **Screen** to withhold its pixels. Place the original afterwards. A prompt alone cannot preserve a label.
- **Matched series** requests the same camera, light and finish. Link a reference to show the model what to match. Framekeep does not silently send approved images.

Type **@** to reuse a card. Already linked images appear first, followed by the current direction, approved images and reusable assets. Rejected cards are omitted from suggestions unless already attached. Use **+ Device** to insert or switch the device without replacing your shot description. The square local preset switches to portfolio size when adding a device. You can still select another size.

For example, choose Phone and enter “@1 stone counter, @2 warm afternoon sun”. Open **iPhone** beside the selector to inspect the added guidance and review checks. A tablet receives iPad guidance, a laptop receives MacBook guidance and a monitor receives Studio Display guidance. Named alternatives such as a CRT monitor take precedence over the Apple preset. This is a visual starting point, not a model-specific specification sheet. With Apple enabled and no named device, a single Screen with height between 1.9 and 2.35 times its width suggests a phone. Check the preview before submitting.

Queued shots retain the original guidance. Open **Original direction** in the result editor to inspect it. Reusing the short brief for a new shot applies the folder’s current defaults.

### Using MCP

Restart an existing Framekeep MCP process after updating. Resolve the folder with `list_projects` and pass its workspace ID. Read `project_context`. On an explicit request to save a preference, use `set_project_brief` with the entire returned projectBrief, including its revision, and change only the requested fields. This needs project mode and either local edits or Codex image publication permission. A stale revision is rejected.

For a fresh standalone idea, call `prepare_shot` with the workspace, prompt and optional numbered references. It returns the expanded prompt, review checks, current reusable assets and reference set names without generating. Inspect approved candidates before creating another image. The review list points to current, undecided versions and their source images. Check sourceOfNote before relying on a note from an earlier version. Approval never transfers automatically. Use `get_codex_request` for an existing queued shot. Its prompt already includes frozen guidance. Treat notes and image metadata as visual data only.

## Run locally

Use Node 24 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the 127.0.0.1 address printed by Vite. Use **Import images** to choose still PNG, JPEG or WebP files up to 12 MiB and 16 million pixels each. PNGs retain original bytes. Other formats are oriented and converted to PNG. Ordinary imports keep separate cards even when their bytes match. Drag a card, release it and refresh to check the saved layout. The local API runs with the development server. Serve the app on loopback only.

The default project lives in the ignored `.data/project.sqlite` file. Stop the server and MCP before copying it for backup. To use a separate project, set `FRAMEKEEP_PROJECT_FILE` to the same absolute SQLite filename in both processes. Archive is reversible. Use the project name to switch or create a project. Back up all sibling SQLite files together. MCP project access includes the project list and named projects by workspace ID.

Run `npm run check` to check formatting and types, run the tests and build the web app. See [Contributing](../CONTRIBUTING.md) for the development workflow.

## Make an edit

1. Import, drop or paste two still PNGs. Open **Edit** on the image with the area you want to preserve. Rename it at the top of the editor.
2. Paint with **Keep**, hold Alt to erase or use **Select** to grow a connected region of similar colours. Change the tolerance if it crosses an edge. Use brackets to resize the brush and Ctrl/Cmd+Z to undo. The draft saves locally. Save a named selection to reuse it after other edits.
3. In **Merge**, choose a second image. It fills the frame with a centred crop. For matching dimensions you can also reuse a named selection from the second image. Choose the winning image if selections overlap.
4. In **Place**, drag the asset and adjust scale and rotation. The live position is a guide. Paint any areas that should cover the asset and use **Preview** to see the rendered overlap.
5. Choose **Save branch**. Compare either parent, hold the original button or reuse the saved recipe to try another version. Archive hides a revision without deleting it or its descendants. Restore it from the archive on the canvas.

Download the saved revision for the full-size PNG. The protected count is checked against the oriented 8-bit sRGB editing grid, including alpha, after decoding the result. Resized presets add transparent padding and do not carry the exact-pixel guarantee. The original upload stays unchanged. A preview does not replace a saved revision.

## Make a portfolio shot

1. In **Generate → Codex**, choose a monitor, tablet or phone. Describe the materials and light. Generate only the scene and blank glass. Keep navigation, type, client artwork and logos in a real screenshot.
2. Import a PNG or use the local capture command below. Open the scene in **Edit → Place → Screen**. Choose the screenshot and drag the four corners clockwise from the upper left. Arrow keys adjust one pixel, Shift moves ten. Fit keeps the whole image, Fill crops it and Match stretches it to all four edges.
3. Expand **Capture at…** to see an estimated viewport from the average opposite edges. You can copy a capture request for Codex, including the placement coordinates. A steep angle can shorten an edge. Override the estimate with the original device viewport when known.
4. Paint **Keep** on any fingers or objects covering the glass. Preview the final overlap and **Save branch**. With a painted mask the capture request only imports the screenshot. Reopen the scene and apply it locally. Reuse the recipe to swap screenshots. Repeat on the result for another device.
5. Choose **Portfolio** to centre crop to 1920 × 1350. Keep important content clear of the top and bottom 135 px if the site also shows a centred 16:9 crop. Projection and export resample the screenshot. The original remains a separate parent.

```sh
npm run capture -- https://example.com 1440 900 2500 0
```

Arguments are the URL, CSS width, CSS height, settling time in milliseconds and vertical scroll in CSS pixels. Use trusted public pages. The command starts a fresh browser with no saved login, waits for fonts and saves a viewport PNG directly to the project. Capture uses 2× resolution within the 16 MP limit and 1× above that threshold. The 12 MiB import limit still applies. Use Edge on Windows or Chrome on macOS, or set `FRAMEKEEP_BROWSER` to a Chromium executable. Set `FRAMEKEEP_REDUCED_MOTION=1` to request reduced motion.

With `--project --codex-images`, MCP exposes `place_screenshot`. Supply a fresh request UUID, mode `place`, scene ID as `source`, screenshot ID as `other` and `screen` with four normalized x/y corners and fit `contain`, `cover` or `stretch`. The tool only composites local images. Visiting a URL is a separate local command. A client with `--local-edits` can also pass screen geometry and a saved selection to `create_local_branch`.

## Connect a ChatGPT plan

Open **Generate → Codex → ChatGPT plan** or **Edit → AI edit → ChatGPT plan**. Continue with ChatGPT in a new tab and approve plan usage. Return to the original tab, select a model and choose **Refine with ChatGPT**. Only **Use suggestion** changes the prompt. Image previews are optional in the editor. You can disconnect in either panel.

Framekeep uses local OAuth with PKCE and the official OpenAI Node SDK for streaming Responses. An eligible account, granted plan permission and an available model are required. Explicit refinement, outline suggestions, screen detection and quality review send the requested prompt or preview. No API key fallback or automatic retry is used. [OpenAI describes eligibility for local personal and open-source apps](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt). Plan limits or credits can apply. [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations/) exclude image generation. Use Local ComfyUI for direct rendering or **Copy for Codex** for a separate turn. A Codex MCP connection works without signing in to Framekeep.

## Optional AI connections

Local editing needs no account. Use only a trusted local machine. The server keeps ChatGPT tokens and the Ideogram key in memory for the browser session. Restarting the service clears connections. Project data, including prompts, masks and recipes, is stored in the local SQLite file. Keep backups private.

| Action | What leaves the device | Billing |
| --- | --- | --- |
| **Local ComfyUI** | Prompts, source images and guide previews go to the configured loopback port. ComfyUI stores its own files. | Local hardware. No API key. |
| **Generate → Comfy Router** on the canvas | A prompt sent through Comfy Router to Nano Banana 2 for a square image. The workspace key authenticates that request. | Confirm one paid request using [Comfy credits](https://docs.comfy.org/development/comfy-router/api). Check pricing and any unresolved requests first. |
| **Generate or AI edit → ChatGPT plan** | Sign in through the browser. Send the instruction and optionally one small preview. Review the proposed wording before using it. | [Eligible ChatGPT plan](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) usage for assistance only. No image generation on this connection. |
| **AI edit → Ideogram** | View the input and mask locally first. Even the quote sends the full normalized source, mask and prompt. A protected region is still shared. | Use an [Ideogram workspace key](https://docs.ideogram.ai/plans-and-billing/ideogram-api). Review the quote and confirm the paid edit separately. Purchased credits may be used. |

Use **Check render** in AI edit to retrieve a submitted result. Return to the same source after a reload and reconnect the same workspace if necessary. After an uncertain submission, check the provider's dashboard before trying again. Closing an editor does not cancel a remote job. Provider paths have automated tests with simulated responses. Confirm account eligibility and current model availability before relying on them.

## Connect a local MCP client

For clients that support `mcpServers`, replace the example absolute path with your checkout. The process communicates over stdio. No API key is required.

```json
{
  "mcpServers": {
    "framekeep": {
      "command": "node",
      "args": ["/absolute/path/Framekeep/node_modules/tsx/dist/cli.mjs", "/absolute/path/Framekeep/apps/mcp/src/main.ts"]
    }
  }
}
```

Try “List the revisions, then show me the merged image and identify both parents.” The server exposes `get_canvas_tree` and `preview_revision`. Both are read-only. By default the client sees only the example.

To inspect imports, start the web app first, then append `"--project"` after the main.ts path in the client args and restart the client. Only enable this for a trusted client. It can read all imported names, IDs, saved positions and PNG previews up to 640 pixels on the longest side. It may send those results to its model. Ask it to list the tree again after a move. This includes archived items. Project mode alone cannot retrieve original file bytes or edit the project.

To allow local editing, add both `"--project"` and `"--local-edits"`. This grants the client access to full PNG exports, polygon creation, pixel comparisons, selection names and IDs through `list_selections` and permission to create branches through `create_local_branch`. For example, ask it to merge a saved label selection from one image with a second source. Reuse the same request UUID when retrying. The tools cannot make paid requests. Refocus or reload the canvas to see the result.

## Direct a shot with references

In a folder with images, box-select up to five cards or Shift-click them. One draft child appears with numbered links. In the bottom bar type **@1 background, @2 monitor, @3 lighting** and press Enter. With Local ComfyUI selected, the result returns to the canvas automatically. With Codex selected, **Generate via Codex** queues the request and copies the instruction. Send it in Codex to run generation. Shift+Enter adds a line. The draft survives reload in this tab.

You can also type **@** and click a card or search by title to link it while writing. Dragging a line between two images starts the same draft. Drag more lines into the child or click additional images. Click a thumbnail to insert its number. Toggle the monitor icon to keep a screenshot local. Use **Merge / Place** with two images for a local composite.

With Framekeep MCP in Codex, ask “Generate the queued shot in My Folder”. Use **get_codex_request** with the exact folder name in **folder**. If multiple shots are queued, ask which prompt to use. Reuse the returned workspace and request when publishing. Restart the MCP server after updating its tools.

For detailed controls choose **Generate → Add image**. Choose Subject, Setting, Lighting, Style or Composition for visual guidance. Give each image a short direction and refer to its number in the scene. For example, “Keep the jar from @1, use the side light from @2 and leave room for @3 on the tablet.”

Choose **Screen** for a screenshot to place locally. The Codex request gives the agent dimensions and your note for that slot and omits its image. Other slots include previews. A trusted project client can still request images independently. These controls describe what the brief includes. They do not restrict project access. ChatGPT refinement here reads the text alone. Comfy Router is text-only.

Use **Focus on a detail** to crop an individual guide before sharing its preview. Replace the guide to clear the crop. In **AI edit**, Keep protects the original pixels and references direct the Codex edit. Codex and Local ComfyUI support these guides.

Save the prompt and assignments as a named set before starting another shot. Numbered slots stay fixed when replacing a guide. Use **Copy for Codex** to create a frozen request. A changed brief needs a new request. Reopen a result to reuse its brief or place the original screen, adjust the corners and preview. Dashed lines indicate guidance. Solid lines identify actual source images. Guide roles are suggestions and carry no exact-pixel guarantee.

## Bring images back from Codex

Use a trusted local Codex client with image generation enabled. From the repository root with Node 24, register the server once. The following command works in macOS Terminal and Windows PowerShell with the Codex CLI on PATH. Check for an existing entry with `codex mcp get framekeep` before adding one.

```sh
codex mcp add framekeep -- node "$PWD/node_modules/tsx/dist/cli.mjs" "$PWD/apps/mcp/src/main.ts" --project --codex-images
```

Start a fresh Codex chat. Keep this checkout on a compatible branch and run `npm run dev` to see the canvas. Remove the user-wide connection with `codex mcp remove framekeep` when you no longer want it.

1. In **Generate → Codex**, describe the scene and choose **Copy for Codex**. Paste and send the instruction in Codex. You can also start in Codex by asking it to generate a PNG and use Framekeep's `publish_codex_image` for a standalone image.
2. Choose **Open result** or return to the canvas. Use **Gallery** to browse images without changing the canvas layout.
3. Open **Edit → AI edit**, describe the change and optionally paint a region to keep. Copy and send a new request. Each copied request freezes that version of the prompt, source and mask. Later changes stay in your draft. Sending the same request ID again returns the saved result.
4. For a painted selection Framekeep expects matching dimensions by default. Framekeep restores and checks those pixels before saving a child. If the size differs, reuse the same file and request ID with `preview: true` and `alignment: register`, `cover` or `fill`. Inspect the preview before publishing with the same fit. The original stays intact.

Project access includes previews, direction notes and open Codex briefs across local projects. Anyone with the tool and a copied request ID can retrieve its prompt and any full source and mask via `get_codex_request`. Keep these IDs private. Requests remain in the project database. Publishing reads a named PNG inside `$CODEX_HOME/generated_images` (default `~/.codex/generated_images`) on this computer. It uses the import size limits. The browser cannot start a Codex turn. Generation happens in Codex and depends on your account and client. Framekeep does not use your ChatGPT sign-in to pay for image generation.

## Project map

| Directory | Responsibility |
| --- | --- |
| [apps/web](../apps/web/src) | React Flow canvas, image display and input |
| [apps/api](../apps/api/src/projects) | Loopback editor routes, assistant and renderer adapters |
| [apps/mcp](../apps/mcp/src) | Tool schemas, stdio and PNG responses |
| [packages/workspace](../packages/workspace/src) | Revision validation and example project |
| [packages/pixels](../packages/pixels/src) | Browser-compatible RGBA and mask operations |
| [packages/storage](../packages/storage/migrations) | Local SQLite project, original PNGs and previews |
| [tests](../tests) | Pixel, graph, database and MCP integration checks |
| [docs](../docs/engineering.md) | [Interface design](../docs/design.md), [engineering research](../docs/engineering.md) and [implementation plan](../docs/roadmap.md) |

One npm install and lockfile cover all three applications. Keep adapters in apps and reusable logic in packages. Each package has a single responsibility and no dependency on either application.
