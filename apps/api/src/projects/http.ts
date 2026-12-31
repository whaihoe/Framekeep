import { importStill } from "../../../../packages/storage/src/importStill.ts";
import type { library } from "../../../../packages/storage/src/library.ts";
import { studio } from "./studio.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  InvalidImage,
  list,
  move,
  preview,
  maxBytes,
} from "../../../../packages/storage/src/project.ts";

const point = z.object({ x: z.number().finite(), y: z.number().finite() });
export async function projectApi(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  catalog?: ReturnType<typeof library>,
) {
  const send = (status: number, message = "") => {
    res.statusCode = status;
    res.end(message);
  };
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  const host = req.headers.host;
  const callback = req.method === "GET" && req.url?.startsWith("/callback?");
  if (
    !/^127\.0\.0\.1:\d+$/.test(host ?? "") ||
    req.socket.remoteAddress !== "127.0.0.1" ||
    (req.headers.origin && req.headers.origin !== "http://" + host) ||
    (!callback && req.headers["sec-fetch-site"] === "cross-site")
  )
    return send(403);
  try {
    const url = new URL(req.url!, "http://" + host);
    const id = url.pathname.slice(1);
    if (id && !/^[a-f0-9-]{36}$/.test(id))
      return await studio(db, url, req, res, catalog);
    if (req.method === "GET") {
      if (!id) {
        res.setHeader("Content-Type", "application/json");
        return send(200, JSON.stringify(list(db)));
      }
      const png = preview(db, id);
      if (!png) return send(404);
      res.setHeader("Content-Type", "image/png");
      return res.end(png);
    }
    if (req.headers.origin !== "http://" + host) return send(403);
    const upload = req.method === "POST" && !id;
    if (!upload && req.method !== "PATCH") return send(405);
    const mime = req.headers["content-type"] ?? "";
    if (
      upload
        ? !["image/png", "image/jpeg", "image/webp"].includes(mime)
        : mime !== "application/json"
    )
      return send(415);
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > (upload ? maxBytes : 1024)) return send(413);
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (upload) {
      const title =
        url.searchParams
          .get("name")
          ?.replace(/[\x00-\x1f]/g, "")
          .trim()
          .slice(0, 100) || "Untitled";
      return send(
        201,
        String(
          await importStill(
            db,
            title,
            bytes,
            mime,
            url.searchParams.get("reuse") === "1",
          ),
        ),
      );
    }
    const parsed = point.safeParse(JSON.parse(bytes.toString()));
    if (!parsed.success) return send(400);
    return send(move(db, id, parsed.data.x, parsed.data.y) ? 204 : 404);
  } catch (error) {
    return send(
      error instanceof InvalidImage || error instanceof SyntaxError ? 400 : 500,
    );
  }
}
