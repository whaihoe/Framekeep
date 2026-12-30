# Building a region-preserving image workspace

The strongest portfolio demonstration is a new background with a verifiably unchanged subject. Let a model propose the background. Give a deterministic compositor the final say over protected pixels.

## Architecture

The [web app](../apps/web/src/main.tsx) sends imports and position updates to a [loopback API](../apps/api/src/projects/http.ts) mounted by Vite. The [storage module](../packages/storage/src/project.ts) keeps original bytes, thumbnails and positions together so one SQLite transaction can commit an import. Decoding happens before the transaction. The [stdio server](../apps/mcp/src/main.ts) defaults to the [fixture](../packages/workspace/src/example.ts). Project mode defaults to read-only. With explicit local editing permission the MCP client can reuse saved masks and the same verified compositor as the browser. Imported revisions and new prompt-only generations are roots. Previews are for inspection only.

The following diagram shows the proposed next stages, including separate file storage and a worker for generated outputs.

```mermaid
flowchart LR
  Browser[React canvas] -->|commands| API[Local workspace service]
  Agent[MCP client] -->|stdio| MCP[MCP adapter]
  MCP -->|commands| API
  API --> DB[(SQLite)]
  API --> Files[Project files]
  API -->|events| Browser
  Worker[Job worker] -->|claim and commit| DB
  Worker -->|read and write| Files
  Worker -->|edit| Provider[Hosted API or ComfyUI]
  Provider -->|candidate| Worker
  Worker --> Restore[Restore locked pixels]
  Restore --> Files
```

Keep a single service on loopback with an explicit origin allowlist and a random session credential. Serve the UI and HTTP routes together in production. Both clients call the same commands. Expose revision IDs, never host paths. A second MCP process should attach to that service instead of starting its own queue.

## Stack decisions

| Area | Choice and evidence | Trade-off |
| --- | --- | --- |
| Browser | React 19, TypeScript and [Vite](https://vite.dev/guide/) | Fast client iteration. No server rendering requirement for a private editor. |
| Graph | [React Flow](https://reactflow.dev/learn/customization/custom-nodes) with image nodes | A merge creates a directed acyclic graph. A strict tree would duplicate the merged result. Offer [Dagre](https://reactflow.dev/examples/layout/dagre) for explicit auto-arrange, preserving manual positions otherwise. |
| Editor | Canvas 2D in a focused editor. Add [react-konva](https://konvajs.org/docs/react/Free_Drawing.html) when transform handles and vector stroke undo justify it. | Avoid a drawing stage for every thumbnail. [tldraw](https://tldraw.dev/community/license) offers a broader whiteboard but requires a production license choice. |
| Pixels | Typed arrays for locks, [Sharp](https://sharp.pixelplumbing.com/api-composite/) for decoding, overlays and PNG output | Browser and server can share the lock routine. Native codecs stay server-side. Use a worker for large images. |
| Service | Node 24, Fastify for planned routes, Zod 4 for shared validation, [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) | The installed v1 SDK passed a stdio integration test. Keep its imports in the adapter and evaluate v2 before expanding tool coverage. |
| Data | [SQLite](https://www.sqlite.org/wal.html) and project files on one host | Simple recovery and local operation. Move to Postgres plus object storage when multiple hosts need to write. WAL relies on local shared memory. |
| Events | HTTP commands and [server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events) | One-way progress is sufficient. Use WebSockets for ComfyUI or future live collaboration. |

## Mask and image contracts

Normalize orientation once using [autoOrient](https://sharp.pixelplumbing.com/api-operation/), convert to sRGB, then decode to 8-bit straight RGBA. Preserve uploaded originals separately. The guarantee applies to the normalized source and lossless output. JPEG re-encoding, transforms and color conversion can all change pixel values.

Store masks in source-image pixels, one byte per pixel. Use 255 for keep and 0 for editable. For Replace, invert the painted selection once when saving. Reject dimension mismatches. Convert pointer coordinates with the inverse of the image-to-screen mapping, accounting for CSS size, letterboxing, pan and zoom. [Canvas transforms](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/getTransform) only include the canvas context transform. Avoid applying device pixel ratio twice.

### Regenerate around a selection

The [OpenAI image guide](https://developers.openai.com/api/docs/guides/image-generation/) describes masks as guidance and applies the mask to the first input. For its alpha-mask path, pass an RGBA PNG with transparent editable pixels. Match the source dimensions. Check model-specific limits before submission.

```ts
// keep has already been validated as a binary mask.
const bytes = Buffer.alloc(width * height * 4, 255)
keep.forEach((value, i) => { bytes[4 * i + 3] = value })
const mask = await sharp(bytes, { raw: { width, height, channels: 4 } })
  .png().toBuffer()
```

After generation, align the candidate and call [restore](../packages/pixels/src/locks.ts). Fail explicitly if a provider changes the crop unexpectedly. Feather outside the lock boundary only. Compare every locked channel against the decoded PNG. A visually similar thumbnail cannot establish equality.

### Merge two revisions

1. Select one keep mask per parent. Map both sources and masks to a common destination. Resample binary masks with nearest-neighbor.
2. Show overlaps before submitting. Record an explicit layer order and let the top selection win. Exact locks on two different values at one location are impossible.
3. Build a composite first. Generate only gaps or a seam band outside the union of locks. Skip generation when everything is covered.
4. Restore both layers in order and persist both parent links. For transformed sources the reference is the rasterized placement. The [example](../packages/workspace/src/example.ts) uses a complete base and a single sky mask.

### Place an upload

Keep the original file, transform matrix, opacity and layer order as a recipe. Offer integer translation at native size for exact opaque placement. [Sharp compositing](https://sharp.pixelplumbing.com/api-composite/) accepts explicit top and left offsets. Alpha blending changes the flattened output. Rotation, scaling and perspective require resampling. Render from the original on each edit to prevent degradation. Generate shadows on a separate layer underneath. Never send a logo through a model when its lettering must survive.

## Provider strategy

Start with a fixture adapter that emits a known candidate. Then add one hosted edit adapter for a GPU-free demo. A local [ComfyUI workflow](https://docs.comfy.org/tutorials/basic/inpaint) makes sense for offline use, custom checkpoints or repeated jobs on an available GPU.

| Question | Hosted image edit | Local ComfyUI |
| --- | --- | --- |
| Cost | Meter input, output, quality and retries against the [current price sheet](https://developers.openai.com/api/docs/pricing/). | Measure GPU seconds, electricity or rental, storage and idle time. |
| Latency | Include upload, queue, inference and download. | Separate model load, queue and inference. Measure cold and warm runs. |
| Privacy | Disclose files leaving the device. Keep provider keys server-side. | Bind to loopback. Review model licenses and custom nodes. Disable external calls for offline mode. |
| Failure | Preserve provider request IDs and reconcile unknown outcomes before retry. | Submit a pinned API workflow to [POST /prompt](https://docs.comfy.org/development/comfyui-server/comms_routes), track prompt_id over /ws and recover from /history/{prompt_id}. |

For ComfyUI, version the exported workflow with checkpoint identifiers, patch only named inputs and verify the mask path with an asymmetric fixture. [Load Image](https://docs.comfy.org/built-in-nodes/LoadImage) can derive a mask from alpha. Verify polarity after graph conversion to avoid double inversion. Do not expose arbitrary workflow JSON as an agent tool.

## Reliable commands and tools

- Use the [migration](../packages/storage/migrations/001-workspace.sql) once per new project. Enable foreign keys per connection. Validate the recipe in Zod before writing. The database checks JSON syntax, parent order and job state constraints. The application must enforce append-only history and valid asset roles.
- Give each action a request ID. In a [short transaction](https://www.sqlite.org/lang_transaction.html) insert a queued job or return the existing job for the same payload. Reject a reused ID with different inputs. Show pending nodes from jobs. Claim with a conditional update and commit before inference.
- Write output to a temporary file, validate dimensions and atomically rename on the same volume. In one transaction insert the asset, revision and parents, then mark the job successful only if still running. Roll back if cancelled. Clean orphaned files after a grace period. Use a lease and heartbeat before adding concurrent workers.
- Add event IDs and replay after reconnect. Refetch a snapshot if the cursor expired. Keep dragging local and save on drop. Follow [React Flow performance guidance](https://reactflow.dev/learn/advanced-use/performance) for memoization. A single 4096-square RGBA frame consumes 64 MiB. Load thumbnails for the graph and full resolution only for active edits.
- Follow [MCP tool guidance](https://modelcontextprotocol.io/specification/2025-11-25/server/tools). Return structured data plus text for metadata and bounded PNGs for visual inspection. Validate project ownership, MIME signatures, decoded pixel counts and request sizes. Treat prompts and metadata as untrusted data. Require explicit user confirmation before paid or external operations.

| Planned tool | Required inputs | Result |
| --- | --- | --- |
| create_generation_node | request ID, prompt, dimensions | job ID |
| apply_region_edit | request ID, source, keep mask, prompt | job ID |
| merge_regions | request ID, two ordered source and mask pairs, placement | job ID |
| place_uploaded_asset | request ID, base, asset ID, transform | revision ID |
| get_job / cancel_job | job ID | current state and optional revision ID |

See the [README](../README.md) for the current tool permissions and experimental provider connections. Automated tests simulate hosted calls without real credentials or charges.
