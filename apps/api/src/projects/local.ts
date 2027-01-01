import { freezeDirection } from "../../../../packages/storage/src/projectBrief.ts";
import { randomInt } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import { z } from "zod";
import {
  freeze,
  guideImage,
} from "../../../../packages/storage/src/references.ts";
import {
  source,
  decode,
  maskFor,
  render,
  recipe,
  Problem,
  type Edit,
} from "../../../../packages/storage/src/render.ts";
import {
  insertRevision,
  decodePng,
  maxBytes,
} from "../../../../packages/storage/src/project.ts";
import { graph, modelsFrom, type Shot } from "./klein.ts";

type Command = Shot & { edit?: Edit; position?: { x: number; y: number } };
const portSchema = z.number().int().min(1024).max(65535);
const dimensions = {
  square: [768, 768],
  portfolio: [1024, 720],
  portrait: [720, 1024],
} as const;

async function request(port: number, path: string, body?: object) {
  try {
    return await fetch("http://127.0.0.1:" + port + path, {
      redirect: "error",
      signal: AbortSignal.timeout(path === "/prompt" ? 30000 : 12000),
      ...(body
        ? body instanceof FormData
          ? { method: "POST", body }
          : {
              method: "POST",
              body: JSON.stringify(body),
              headers: { "Content-Type": "application/json" },
            }
        : {}),
    });
  } catch {
    throw new Problem(
      "Cannot reach ComfyUI on port " +
        port +
        ". Start it on this computer and check the port.",
    );
  }
}
async function read(res: Response, limit: number) {
  if (!res.ok || !res.body)
    throw new Problem(
      "ComfyUI could not return the requested data. Check its console.",
    );
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > limit) {
      throw new Problem(
        "ComfyUI response too large. Check the selected model and output size.",
      );
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
async function json(res: Response) {
  const data = await read(res, 32 * 1024 * 1024);
  try {
    return JSON.parse(data.toString());
  } catch {
    throw new Problem("Expected the ComfyUI server. Check the port.");
  }
}
export async function inspectLocal(port: number) {
  const models = modelsFrom(
    await json(await request(portSchema.parse(port), "/object_info")),
  );
  return { port, models };
}
const round = (n: number) => Math.max(64, Math.round(n / 16) * 16);
async function upload(port: number, bytes: Uint8Array, name: string) {
  const input = sharp(bytes, { limitInputPixels: 16000000 });
  const { width, height } = await input.metadata();
  const scale = Math.min(1, 896 / Math.max(width, height));
  const png = await input
    .resize(round(width * scale), round(height * scale), { fit: "fill" })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append(
    "image",
    new Blob([new Uint8Array(png)], { type: "image/png" }),
    name,
  );
  form.append("type", "input");
  const result = await json(await request(port, "/upload/image", form));
  if (result.name !== name || result.subfolder)
    throw new Problem("ComfyUI returned an unexpected input name.");
  return name;
}
function lookup(db: DatabaseSync, id?: string) {
  return db
    .prepare(
      "SELECT request_id,command,status,provider_id,r.id AS child FROM job LEFT JOIN revision r ON result_seq=r.seq WHERE json_extract(command,'$.kind')='local' AND " +
        (id
          ? "request_id=?"
          : "status='running' ORDER BY job.rowid DESC LIMIT 1"),
    )
    .get(...(id ? [id] : []));
}
export function activeLocal(db: DatabaseSync) {
  const row = lookup(db);
  if (!row) return {};
  const { request, parent, prompt, position, references, port } = JSON.parse(
    String(row.command),
  ) as Command;
  return { request, parent, prompt, position, references, port };
}
function stop(db: DatabaseSync, id: string, status: "cancelled" | "failed") {
  return db
    .prepare(
      "UPDATE job SET status=? WHERE request_id=? AND status='running' AND json_extract(command,'$.kind')='local'",
    )
    .run(status, id).changes;
}
const spec = z.object({
  request: z.uuid(),
  port: portSchema,
  prompt: z.string().trim().min(1).max(2000),
  size: z.enum(["square", "portfolio", "portrait"]).default("square"),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
  references: z.unknown().optional(),
  edit: recipe.optional(),
});
export async function startLocal(
  db: DatabaseSync,
  parent: string,
  data: unknown,
) {
  const input = spec.parse(data);
  const { request: id, port, prompt, position } = input;
  const known = lookup(db, id);
  if (known) {
    const old = JSON.parse(String(known.command));
    if (old.prompt !== prompt || old.parent !== parent || old.port !== port)
      throw new Problem("Request already used.");
    return { request: id, status: known.status, child: known.child };
  }
  const refs = freeze(db, input.references ?? [], prompt, parent).sort(
    (a, b) => a.slot - b.slot,
  );
  let [width, height]: readonly number[] = dimensions[input.size];
  let edit: Edit | undefined;
  if (parent) {
    const base = await decode(source(db, parent).bytes);
    if (input.edit?.mode !== "ai") throw new Problem("Select AI edit.");
    const keep = await maskFor(input.edit, base);
    if (!keep.includes(0))
      throw new Problem("Leave part of the image open to edit.");
    if (keep.includes(255))
      edit = {
        ...input.edit,
        prompt,
        alignment: input.edit.alignment ?? "fill",
        second: undefined,
        secondName: undefined,
        other: "",
      };
    const scale = Math.min(1, 1024 / Math.max(base.width, base.height));
    width = round(base.width * scale);
    height = round(base.height * scale);
  }
  const artDirection = freezeDirection(db, prompt, refs);
  const { models } = await inspectLocal(port);
  const shot: Command = {
    kind: "local",
    artDirection,
    request: id,
    models,
    port,
    width,
    height,
    seed: randomInt(2 ** 32),
    prompt,
    parent,
    position,
    edit,
    references: refs,
  };
  const claim = db
    .prepare(
      "INSERT INTO job(request_id,command,status) SELECT ?,?,'running' WHERE NOT EXISTS (SELECT 1 FROM job WHERE status='running' AND json_extract(command,'$.kind')='local')",
    )
    .run(id, JSON.stringify(shot));
  if (!claim.changes)
    throw new Problem(
      "A local render is already active in this folder. Check its progress first.",
    );
  let sent = false;
  try {
    const files: string[] = [];
    const add = async (bytes: Uint8Array) =>
      files.push(
        await upload(
          port,
          bytes,
          "framekeep_" + id + "_" + files.length + ".png",
        ),
      );
    if (parent) await add(source(db, parent).bytes);
    for (const ref of refs)
      if (ref.role !== "Screen") await add(await guideImage(db, ref));
    const promptGraph = graph(shot, files);
    if (lookup(db, id)?.status !== "running")
      return { request: id, status: "cancelled" };
    sent = true;
    const res = await request(port, "/prompt", {
      prompt_id: id,
      prompt: promptGraph,
    });
    if (res.status === 400 || res.status === 422) {
      sent = false;
      throw new Problem(
        "ComfyUI rejected the workflow. Check the Klein models and node versions in its console.",
      );
    }
    const remote = z.uuid().parse((await json(res)).prompt_id);
    db.prepare("UPDATE job SET provider_id=? WHERE request_id=?").run(
      remote,
      id,
    );
    return { request: id, status: "queued" };
  } catch (e) {
    if (!sent) {
      stop(db, id, "failed");
      throw e;
    }
    // The server may have accepted a POST whose response was lost. Never resubmit it.
    return { request: id, status: "unknown" };
  }
}
export async function pollLocal(db: DatabaseSync, id: string, cancel = false) {
  const row = lookup(db, z.uuid().parse(id));
  if (!row) throw new Problem("Local job not found in this folder.");
  if (row.status !== "running") return { status: row.status, child: row.child };
  const shot = JSON.parse(String(row.command)) as Command;
  const remote = z.uuid().parse(row.provider_id ?? id);
  const { port } = shot;
  if (cancel) {
    if (!stop(db, id, "cancelled")) return pollLocal(db, id);
    let stopped = false;
    try {
      stopped =
        (await json(await request(port, "/api/jobs/" + remote + "/cancel", {})))
          .cancelled === true;
    } catch {}
    return { status: "cancelled", stopped };
  }
  const history = (await json(await request(port, "/history/" + remote)))[
    remote
  ];
  if (!history) {
    const queue = await json(await request(port, "/queue"));
    const index = queue.queue_pending?.findIndex(
      (r: unknown[]) => r[1] === remote,
    );
    if (index >= 0) return { status: "queued", place: index + 1 };
    return {
      status: queue.queue_running?.some((r: unknown[]) => r[1] === remote)
        ? "rendering"
        : "unknown",
    };
  }
  if (
    history.status?.status_str === "error" ||
    history.status?.completed === false
  ) {
    stop(db, id, "failed");
    return { status: "failed" };
  }
  const image = history.outputs?.["13"]?.images?.[0];
  if (
    !image ||
    image.type !== "output" ||
    image.subfolder ||
    !String(image.filename).startsWith("Framekeep_" + id + "_") ||
    !/^Framekeep_[\w-]+\.png$/.test(image.filename)
  )
    throw new Problem(
      "No matching PNG in ComfyUI history. Check its output folder.",
    );
  const raw = await read(
    await request(
      port,
      "/view?" +
        new URLSearchParams({ filename: image.filename, type: "output" }),
    ),
    maxBytes,
  );
  const decoded = await decodePng(raw);
  if (decoded.width !== shot.width || decoded.height !== shot.height)
    throw new Problem("ComfyUI returned an unexpected image size.");
  let bytes = await sharp(raw).png().toBuffer();
  if (shot.edit)
    bytes = (await render(db, shot.parent, shot.edit, bytes)).bytes;
  const saved = await decodePng(bytes);
  const latest = lookup(db, id);
  if (latest?.status !== "running")
    return { status: latest?.status, child: latest?.child };
  const child = insertRevision(
    db,
    shot.prompt.slice(0, 60),
    bytes,
    saved,
    shot,
    shot.parent ? [shot.parent] : [],
    undefined,
    id,
  );
  return { status: "succeeded", child };
}
