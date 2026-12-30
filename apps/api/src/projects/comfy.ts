import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import sharp from "sharp";
import { insertRevision } from "../../../../packages/storage/src/project.ts";
import { Problem } from "../../../../packages/storage/src/render.ts";

const model = "vertexai/gemini-3.1-flash-image";
const submission = z.object({
  request: z.uuid(),
  prompt: z.string().trim().min(1).max(2000),
  key: z.string().trim().min(1).max(500),
  confirmed: z.literal(true),
});
export async function generate(db: DatabaseSync, input: unknown) {
  const { request, prompt, key } = submission.parse(input);
  const command = JSON.stringify({ kind: "generate", model, prompt });
  const previous = db
    .prepare(
      "SELECT command,status,revision.id AS result FROM job LEFT JOIN revision ON result_seq=seq WHERE request_id=?",
    )
    .get(request);
  if (previous) {
    if (previous.command !== command)
      throw new Problem("Request already used.");
    if (previous.result) return { child: previous.result };
    throw new Problem(
      "Review the previous request in Comfy before starting another.",
    );
  }
  db.prepare(
    "INSERT INTO job(request_id,command,status) VALUES (?,?,'running')",
  ).run(request, command);
  try {
    const res = await fetch(
      "https://api.comfy.org/v2/models/" + model + "?fallback_provider=false",
      {
        method: "POST",
        headers: {
          "X-API-Key": key,
          "Idempotency-Key": request,
          "Content-Type": "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(120000),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ["IMAGE"],
            imageConfig: { aspectRatio: "1:1" },
          },
        }),
      },
    );
    db.prepare("UPDATE job SET provider_id=? WHERE request_id=?").run(
      res.headers.get("x-comfy-request-id"),
      request,
    );
    if (!res.ok) {
      if ([400, 401, 402, 403, 429].includes(res.status)) {
        db.prepare("UPDATE job SET status='failed' WHERE request_id=?").run(
          request,
        );
        throw new Problem(
          "Comfy rejected this request (" +
            res.status +
            "). Check the key, balance or prompt.",
        );
      }
      throw Error();
    }
    const json = await res.json();
    const data = json.candidates?.[0]?.content?.parts?.find(
      (p: { inlineData?: unknown }) => p.inlineData,
    )?.inlineData?.data;
    if (typeof data !== "string" || data.length > 50000000) throw Error();
    const { data: png, info } = await sharp(Buffer.from(data, "base64"), {
      limitInputPixels: 16000000,
    })
      .autoOrient()
      .png()
      .toBuffer({ resolveWithObject: true });
    const thumbnail = await sharp(png)
      .resize(640, 640, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const child = insertRevision(
      db,
      prompt.slice(0, 60),
      png,
      { width: info.width, height: info.height, thumbnail },
      JSON.parse(command),
      [],
      undefined,
      request,
    );
    return { child };
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(
      "No output received. Check Comfy usage for " +
        request +
        " before starting another paid request.",
    );
  }
}
