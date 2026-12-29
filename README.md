# Framekeep

Take the sky from one image and the mountains from another. Keep both originals, inspect the result and trace it back to its sources.

![Two draggable source images feeding a merged landscape](docs/canvas.png)

**Local workspace** · Import one or more PNGs, arrange them and reopen the project after a restart. The first successful import replaces the synthetic example on screen. The original files and canvas positions stay on this device. No model or account is required.

**Demo** · An empty workspace and the static build show a reproducible two-parent merge. Dragging the demo images is temporary. Painting masks, merging your own uploads, generation and asset placement are planned.

## Run locally

Use Node 24 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the 127.0.0.1 address printed by Vite. Use **Import PNG** to choose still PNGs up to 12 MiB and 16 million pixels each. Drag a card, release it and refresh to check the saved layout. The local API runs with the development server. Serve the app on loopback only.

One project lives in the ignored `.data/project.sqlite` file. Stop the server and MCP before copying it for backup. To use a separate project, set `FRAMEKEEP_PROJECT_FILE` to the same absolute SQLite filename in both processes. There is no in-app removal or project switcher yet.

Run `npm run check` to check formatting and types, run the tests and build the web app. See [Contributing](CONTRIBUTING.md) for the development workflow.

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

To inspect imports, start the web app first, then append `"--project"` after the main.ts path in the client args and restart the client. Only enable this for a trusted client. It can read all imported names, IDs, saved positions and PNG previews up to 640 pixels on the longest side. It may send those results to its model. Ask it to list the tree again after a move. The tools cannot read original file bytes or edit the project.

## Project map

| Directory | Responsibility |
| --- | --- |
| [apps/web](apps/web/src) | React Flow canvas, image display and input |
| [apps/api](apps/api/src/projects) | Loopback import, preview and position routes |
| [apps/mcp](apps/mcp/src) | Tool schemas, stdio and PNG responses |
| [packages/workspace](packages/workspace/src) | Revision validation and example project |
| [packages/pixels](packages/pixels/src) | Browser-compatible RGBA and mask operations |
| [packages/storage](packages/storage/migrations) | Local SQLite project, original PNGs and previews |
| [tests](tests) | Pixel, graph, database and MCP integration checks |
| [docs](docs/engineering.md) | [Interface design](docs/design.md), [engineering research](docs/engineering.md) and [implementation plan](docs/roadmap.md) |

One npm install and lockfile cover both applications. Keep adapters in apps and reusable logic in packages. Each package has a single responsibility and no dependency on either application.
