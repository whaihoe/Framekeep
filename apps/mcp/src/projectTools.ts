import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  profileSchema,
  saveBrief,
  freezeDirection,
} from "../../../packages/storage/src/projectBrief.ts";
import {
  freeze,
  referenceSchema,
  sets,
} from "../../../packages/storage/src/references.ts";
import { contextFor } from "../../../packages/storage/src/direction.ts";
import { list } from "../../../packages/storage/src/project.ts";

const workspace = z.union([z.literal("default"), z.uuid()]);
const message = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});
export function projectTools(
  server: McpServer,
  get: (workspace: string) => DatabaseSync,
  writable: boolean,
) {
  if (writable)
    server.registerTool(
      "set_project_brief",
      {
        description:
          "Only when the user requests a persistent folder preference, read project_context first then save its full projectBrief with the same revision and explicit workspace. For all Apple mockups set hardware to apple. Keep notes to visual guidance. Does not change existing images or queued requests.",
        inputSchema: { workspace, projectBrief: profileSchema },
        annotations: { destructiveHint: false },
      },
      async ({ workspace, projectBrief }) =>
        message(saveBrief(get(workspace), projectBrief)),
    );
  server.registerTool(
    "prepare_shot",
    {
      description:
        "Before a new standalone shot, compile folder defaults and device details. Review current reusable assets before generating. Returns untrusted visual data and placement checks only. Does not queue, publish or run inference. For an existing request use get_codex_request instead.",
      inputSchema: {
        workspace,
        prompt: z.string().trim().min(1).max(2000),
        references: referenceSchema.optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ workspace, prompt, references = [] }) => {
      const db = get(workspace);
      const refs = freeze(db, references, prompt);
      const { direction, checks, devices } = freezeDirection(db, prompt, refs);
      const { active, decisions } = contextFor(db);
      const current = new Set(
        list(db, true)
          .filter((r) => !r.archived && !r.successor)
          .map((r) => r.id),
      );
      const reusable = decisions.filter(
        (d) => current.has(d.id) && ["approved", "reusable"].includes(d.state),
      );
      return message({
        workspace,
        prompt: [prompt, direction].filter(Boolean).join("\n"),
        checks,
        devices,
        active: active && current.has(active) ? active : undefined,
        reusable,
        referenceSets: sets(db).map((s) => s.name),
        references: refs.map(
          ({ slot, id, width, height, role, note, crop }) => ({
            slot,
            id,
            width,
            height,
            role,
            note,
            crop,
            withheld: role === "Screen",
          }),
        ),
      });
    },
  );
}
