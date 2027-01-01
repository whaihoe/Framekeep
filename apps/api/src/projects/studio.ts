import {
  projectBrief,
  saveBrief,
} from "../../../../packages/storage/src/projectBrief.ts";
import { activeLocal, startLocal, pollLocal, inspectLocal } from "./local.ts";
import {
  queueBrief,
  reviewGuides,
} from "../../../../packages/storage/src/briefs.ts";
import {
  freeze,
  sets,
  saveSet,
} from "../../../../packages/storage/src/references.ts";
import {
  folderIndex,
  renameFolder,
  copyImage,
} from "../../../../packages/storage/src/folders.ts";
import type { library } from "../../../../packages/storage/src/library.ts";
import { difference } from "../../../../packages/storage/src/difference.ts";
import { screenSchema } from "../../../../packages/storage/src/render.ts";
import {
  reapply,
  saveVersion,
} from "../../../../packages/storage/src/versions.ts";
import {
  contextFor,
  decide,
  cancelRequest,
} from "../../../../packages/storage/src/direction.ts";
import {
  polygonMask,
  parseOutline,
} from "../../../../packages/storage/src/outline.ts";
import {
  projects,
  createProject,
} from "../../../../packages/storage/src/library.ts";
import {
  readDraft,
  saveDraft,
  checkpoint,
  checkpoints,
} from "../../../../packages/storage/src/drafts.ts";
import {
  outbound,
  decode,
  maskFor,
} from "../../../../packages/storage/src/render.ts";
import { generate } from "./comfy.ts";
import type { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { list, preview } from "../../../../packages/storage/src/project.ts";
import {
  source,
  recipe,
  commitEdit,
  Problem,
  render,
} from "../../../../packages/storage/src/render.ts";
import { Assistant } from "./assistant.ts";
import { Renderer } from "./ideogram.ts";

const sessions = new Map<
  string,
  { renderer: Renderer; assistant: Assistant; seen: number }
>();
export async function studio(
  db: DatabaseSync,
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  catalog?: ReturnType<typeof library>,
) {
  const sid = req.headers.cookie?.match(/(?:^|; )framekeep=([a-f0-9-]+)/)?.[1];
  const session = sid ? sessions.get(sid) : undefined;
  const send = (data: unknown, status = 200) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  };
  const image = (value: Uint8Array) => {
    res.setHeader("Content-Type", "image/png");
    res.end(value);
  };
  const action = url.pathname.slice(1);
  const id = url.searchParams.get("id") ?? "";
  try {
    if (req.method === "GET" && action === "workspace") {
      if (req.headers["sec-fetch-site"] !== "same-origin") return send({}, 403);
      for (const [key, s] of sessions)
        if (Date.now() - s.seen > 8 * 3600000) sessions.delete(key);
      if (!session || !sessions.has(sid!)) {
        const key = randomUUID();
        sessions.set(key, {
          renderer: new Renderer(),
          assistant: new Assistant(),
          seen: Date.now(),
        });
        res.setHeader(
          "Set-Cookie",
          "framekeep=" + key + "; Path=/api/images; HttpOnly; SameSite=Lax",
        );
      }
      if (session && sessions.has(sid!) && url.searchParams.has("after")) {
        const latest =
          db.prepare("SELECT id FROM revision ORDER BY seq DESC LIMIT 1").get()
            ?.id ?? "";
        if (latest === url.searchParams.get("after")) {
          res.statusCode = 204;
          res.end();
          return;
        }
      }
      return send(list(db, true));
    }
    if (!session || Date.now() - session.seen > 8 * 3600000)
      return send({ error: "Reload to open a new session." }, 403);
    session.seen = Date.now();
    const { renderer, assistant } = session;
    if (req.method === "GET" && action === "callback") {
      res.setHeader("Referrer-Policy", "no-referrer");
      try {
        await assistant.finish(url);
        res.writeHead(303, { Location: "/#connected" });
        res.end();
      } catch {
        res.writeHead(303, { Location: "/#signin-failed" });
        res.end();
      }
      return;
    }
    if (req.method === "GET" && action === "file")
      return image(source(db, id).bytes);
    if (
      req.method !== "POST" ||
      req.headers.origin !== url.origin ||
      req.headers["content-type"] !== "application/json"
    )
      return send({}, 403);
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 12100000)
        return send(
          { error: "Mask too detailed. Simplify the selection." },
          413,
        );
      chunks.push(chunk);
    }
    const input = JSON.parse(Buffer.concat(chunks).toString());
    if (action === "local-check") return send(await inspectLocal(input.port));
    if (action === "local-active") return send(activeLocal(db));
    if (action === "local-start") return send(await startLocal(db, id, input));
    if (action === "local-poll" || action === "local-cancel")
      return send(
        await pollLocal(db, input.request, action === "local-cancel"),
      );
    if (action === "scenes" || action === "save-scene") {
      if (action === "save-scene") {
        const name = z.string().trim().min(1).max(60).parse(input.name);
        const screen = screenSchema.parse(input.screen);
        if (
          !db
            .prepare("INSERT OR IGNORE INTO settings VALUES (?,?)")
            .run("scene:" + name, JSON.stringify(screen)).changes
        )
          throw new Problem("Choose a new template name.");
      }
      return send(
        db
          .prepare(
            "SELECT substr(name,7) AS name,value FROM settings WHERE name LIKE 'scene:%' ORDER BY name",
          )
          .all()
          .map(({ name, value }) => ({
            name,
            screen: JSON.parse(String(value)),
          })),
      );
    }
    if (action === "difference") {
      const result = await difference(db, id, z.uuid().parse(input.other));
      res.setHeader("X-Changed-Pixels", result.changed);
      return image(result.bytes);
    }
    if (action === "project-brief") return send(projectBrief(db));
    if (action === "save-brief") return send(saveBrief(db, input));
    if (action === "direction") return send(contextFor(db));
    if (action === "decision") {
      decide(db, id, input);
      return send({});
    }
    if (action === "cancel-request") {
      cancelRequest(db, z.uuid().parse(input.request));
      return send({});
    }
    if (catalog && action === "folders")
      return send(
        folderIndex(db, catalog).map(({ images, ...p }) => ({
          ...p,
          count: images.length,
          cover: images.find((i) => i.active)?.id ?? images.at(-1)?.id,
        })),
      );
    if (catalog && action === "rename-folder") {
      renameFolder(db, id, input.name);
      return send({});
    }
    if (catalog && action === "copy-image") {
      const folder = z.union([z.literal("default"), z.uuid()]);
      return send({
        id: await copyImage(
          catalog,
          folder.parse(input.from),
          folder.parse(input.to),
          z.uuid().parse(id),
        ),
      });
    }
    if (action === "projects") return send(projects(db));
    if (action === "new-project") {
      try {
        return send(createProject(db, input.name));
      } catch {
        return send(
          { error: "Use a unique folder name of up to 60 characters." },
          400,
        );
      }
    }
    if (action === "reference-sets") return send(sets(db));
    if (action === "save-set") return send(saveSet(db, input));
    if (action === "review-guides")
      return send(
        await reviewGuides(
          db,
          freeze(
            db,
            input.references,
            z.string().max(2000).parse(input.prompt),
          ),
        ),
      );
    if (action === "codex") {
      const prompt = z.string().trim().min(1).max(2000).parse(input.prompt);
      let edit;
      if (id) {
        const data = recipe.parse(input.edit);
        if (data.mode !== "ai") throw new Problem("Choose AI edit first.");
        const frame = await decode(source(db, id).bytes);
        const keep = await maskFor(data, frame);
        if (!keep.includes(0))
          throw new Problem("Leave part of the image open to edit.");
        if (keep.includes(255))
          edit = {
            ...data,
            prompt,
            second: undefined,
            secondName: undefined,
            other: "",
          };
      }
      return send(
        queueBrief(db, {
          position: z
            .object({ x: z.number().finite(), y: z.number().finite() })
            .optional()
            .parse(input.position),
          prompt,
          parent: id,
          edit,
          references: freeze(db, input.references ?? [], prompt, id),
        }),
      );
    }
    if (action === "codex-result") {
      const result = db
        .prepare(
          "SELECT status,revision.id AS child FROM job LEFT JOIN revision ON result_seq=seq WHERE request_id=? AND json_extract(command,'$.kind')='codex'",
        )
        .get(z.uuid().parse(input.request));
      return send(result ?? {});
    }
    if (action === "generate") return send(await generate(db, input));
    if (action === "recent")
      return send({
        pending: db
          .prepare(
            "SELECT request_id FROM job WHERE status='running' AND json_extract(command,'$.kind')='generate'",
          )
          .all()
          .map((row) => row.request_id),
      });
    if (action === "connect") {
      renderer.connect(z.string().max(500).parse(input.key));
      return send({ connected: !!renderer.key });
    }
    if (action === "login")
      return send({ url: assistant.begin(db, url.origin) });
    if (action === "logout") {
      await assistant.disconnect();
      return send({});
    }
    if (action === "inspect") {
      const task = z.enum(["outline", "review", "screen"]).parse(input.task);
      const img = preview(db, id);
      if (!img || input.consent !== true)
        throw new Problem("Approve sharing a preview first.");
      const text = await assistant.assist(
        z.string().trim().min(1).max(120).parse(input.subject),
        z.string().parse(input.model),
        img,
        false,
        task,
      );
      if (task === "review") return send({ text });
      const corners = parseOutline(text);
      if (task === "screen") {
        if (corners.length !== 4)
          throw new Problem("No clear screen. Set the corners manually.");
        return send({ corners });
      }
      return send({
        mask: await polygonMask(db, id, corners, input.outside === true),
      });
    }
    if (action === "assist")
      return send({
        prompt: await assistant.assist(
          z.string().min(1).max(2000).parse(input.prompt),
          z.string().parse(input.model),
          id && input.include === true ? preview(db, id) : undefined,
          !id,
        ),
      });
    if (action === "status")
      return send({ connected: !!renderer.key, models: assistant.models });
    const selections = () =>
      db
        .prepare(
          "SELECT id,label,mask FROM selection WHERE source=? ORDER BY rowid DESC",
        )
        .all(id);
    if (action === "selections") return send(selections());
    if (action === "pin") {
      const edit = recipe.parse(input.edit);
      if (!edit.label.trim() || !edit.mask)
        throw new Problem("Name your selection first.");
      db.prepare(
        "INSERT INTO selection VALUES (?,?,?,?) ON CONFLICT(source,label) DO UPDATE SET mask=excluded.mask",
      ).run(randomUUID(), id, edit.label.trim(), edit.mask);
      return send(selections());
    }
    if (action === "details") {
      const jobs = db
        .prepare(
          "SELECT id,state FROM submission WHERE source=? AND state IN ('sending','pending')",
        )
        .all(id);
      return send({
        ...readDraft(db, id),
        checkpoints: checkpoints(db, id),
        recipe: source(db, id).recipe,
        jobs,
        selections: selections(),
      });
    }
    if (action === "rename") {
      const title = z.string().trim().min(1).max(100).parse(input.title);
      db.prepare("UPDATE revision SET title=? WHERE id=?").run(title, id);
      return send({});
    }
    if (action === "archive") {
      db.prepare(
        "INSERT INTO editor(revision_id,archived) VALUES (?,?) ON CONFLICT(revision_id) DO UPDATE SET archived=excluded.archived",
      ).run(id, Number(z.boolean().parse(input.archived)));
      return send({});
    }
    if (action === "poll")
      return send(await renderer.poll(db, id, z.uuid().parse(input.job)));
    if (action === "restore") {
      const snapshot = db
        .prepare("SELECT draft FROM checkpoint WHERE id=? AND source=?")
        .get(z.uuid().parse(input.checkpoint), id);
      if (!snapshot) throw new Problem("Checkpoint unavailable.");
      const result = saveDraft(
        db,
        id,
        recipe.parse(JSON.parse(String(snapshot.draft))),
        z.int().nonnegative().parse(input.version),
        "Before restore",
      );
      return result
        ? send(result)
        : send(
            {
              error:
                "Draft changed in another tab. Reopen the image before restoring.",
            },
            409,
          );
    }
    if (action === "reapply") return send(await reapply(db, id));
    const edit = recipe.parse(input.edit);
    if (action === "version")
      return send(
        await saveVersion(db, id, edit, z.uuid().parse(input.previous)),
      );
    if (action === "checkpoint") {
      checkpoint(
        db,
        id,
        z.string().trim().min(1).max(80).parse(input.name),
        edit,
      );
      return send(checkpoints(db, id));
    }
    if (action === "draft") {
      const result = saveDraft(
        db,
        id,
        edit,
        z.int().nonnegative().parse(input.version),
        input.reuse === true ? "Before recipe reuse" : undefined,
      );
      return result
        ? send(result)
        : send({ error: "Draft changed in another tab." }, 409);
    }
    if (action === "outbound") {
      const { original, mask } = await outbound(db, id, edit);
      return image(input.mask ? mask : original);
    }
    if (action === "quote") return send(await renderer.propose(db, id, edit));
    if (action === "submit")
      return send(
        await renderer.propose(db, id, edit, z.uuid().parse(input.approval)),
      );
    if (action === "apply") return send(await commitEdit(db, id, edit));
    if (action === "proof") return image((await render(db, id, edit)).bytes);
    return send({}, 404);
  } catch (e) {
    return send(
      {
        error:
          e instanceof Problem
            ? e.message
            : "Could not finish. Check the inputs or connection and review pending jobs.",
      },
      400,
    );
  }
}
