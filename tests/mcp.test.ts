import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { frames, revisions } from "../packages/workspace/src/example.ts";

test(
  "stdio client discovers tools and receives the same graph and lossless preview as the canvas",
  { timeout: 15000 },
  async () => {
    const client = new Client({ name: "test", version: "1" });
    try {
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ["--import", "tsx", "apps/mcp/src/main.ts"],
        }),
      );
      assert.deepEqual(
        (await client.listTools()).tools.map((t) => t.name).sort(),
        ["get_canvas_tree", "preview_revision"],
      );
      const tree = await client.callTool({ name: "get_canvas_tree" });
      assert.deepEqual(tree.structuredContent, { revisions });
      const result = await client.callTool({
        name: "preview_revision",
        arguments: { id: "mix" },
      });
      const [image] = result.content as { type: string; data: string }[];
      assert.equal(image.type, "image");
      const pixels = await sharp(Buffer.from(image.data, "base64"))
        .raw()
        .toBuffer();
      assert.deepEqual(pixels, Buffer.from(frames.mix.rgba));
      assert.ok(
        (
          await client.callTool({
            name: "preview_revision",
            arguments: { id: "unknown" },
          })
        ).isError,
      );
    } finally {
      await client.close();
    }
  },
);
