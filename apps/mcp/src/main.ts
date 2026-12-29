import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import sharp from "sharp";
import { z } from "zod";
import { frames, revisions } from "../../../packages/workspace/src/example.ts";

const server = new McpServer({ name: "framekeep", version: "0.1.0" });
server.registerTool(
  "get_canvas_tree",
  {
    description:
      "List demo revisions in creation order, including both merge parents.",
    annotations: { readOnlyHint: true },
  },
  async () => {
    const data = { revisions };
    return {
      structuredContent: data,
      content: [{ type: "text", text: JSON.stringify(data) }],
    };
  },
);
server.registerTool(
  "preview_revision",
  {
    description: "Inspect a demo revision as a PNG.",
    inputSchema: { id: z.enum(["dusk", "blue", "mix"]) },
    annotations: { readOnlyHint: true },
  },
  async ({ id }) => {
    const { rgba, width, height } = frames[id];
    const png = await sharp(rgba, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer();
    return {
      content: [
        { type: "image", mimeType: "image/png", data: png.toString("base64") },
      ],
    };
  },
);
await server.connect(new StdioServerTransport());
