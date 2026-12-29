# Framekeep

Take the sky from one image and the mountains from another. Keep both originals, inspect the result and trace it back to its sources.

![Two draggable source images feeding a merged landscape](docs/canvas.png)

**Working prototype** · Drag the three revisions, pan and zoom, or inspect the same example through a local MCP client. The example runs entirely offline after installation. A binary mask copies the sky from the first source over the second. The image data is synthetic and reproducible.

**Planned** · User uploads, brush selection, saved positions, generation jobs and AI-assisted editing. The SQLite schema is tested in memory. The running demo still uses a fixture and resets on refresh.

## Run locally

Use Node 24 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Run `npm run check` to check formatting and types, run the tests and build the web app. See [Contributing](CONTRIBUTING.md) for the development workflow.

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

Try “List the revisions, then show me the merged image and identify both parents.” The server exposes `get_canvas_tree` and `preview_revision`. Both are read-only. The client and the web app share the example data, with no live synchronization of canvas positions.

## Project map

| Directory | Responsibility |
| --- | --- |
| [apps/web](apps/web/src) | React Flow canvas, image display and input |
| [apps/mcp](apps/mcp/src) | Tool schemas, stdio and PNG responses |
| [packages/workspace](packages/workspace/src) | Revision validation and example project |
| [packages/pixels](packages/pixels/src) | Browser-compatible RGBA and mask operations |
| [packages/storage](packages/storage/migrations) | Ordered SQL migrations for local projects |
| [tests](tests) | Pixel, graph, database and MCP integration checks |
| [docs](docs/engineering.md) | [Interface design](docs/design.md), [engineering research](docs/engineering.md) and [implementation plan](docs/roadmap.md) |

One npm install and lockfile cover both applications. Keep adapters in apps and reusable logic in packages. Each package has a single responsibility and no dependency on either application.
