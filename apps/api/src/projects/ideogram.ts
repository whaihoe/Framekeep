import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  commitEdit,
  outbound,
  Problem,
  type Edit,
} from "../../../../packages/storage/src/render.ts";

const api = "https://api.ideogram.ai/v2/";
const endpoint = api + "image/precise-edit/ideogram-4-5";
class Rejected extends Problem {}
export class Renderer {
  key = "";
  offer?: { id: string; source: string; command: string; until: number };
  connect(key: string) {
    this.key = key.trim();
    this.offer = undefined;
  }
  async request(path: string, body?: FormData) {
    if (!this.key)
      throw new Problem("Enter your Ideogram workspace key first.");
    const result = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { "Api-Key": this.key },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(45000),
    });
    if ([402, 429].includes(result.status))
      throw new Rejected(
        "Ideogram declined the request. Check credits or wait for the rate limit to reset.",
      );
    if (!result.ok)
      throw new Problem(
        "Ideogram returned " +
          result.status +
          ". Check your key, credits and job status before retrying.",
      );
    return result.json();
  }
  async propose(db: DatabaseSync, id: string, edit: Edit, approval?: string) {
    if (edit.mode !== "ai") throw new Problem("Select AI edit.");
    const command = JSON.stringify(edit);
    const { original, mask } = await outbound(db, id, edit);
    const form = new FormData();
    form.set(
      "image",
      new Blob([new Uint8Array(original)], { type: "image/png" }),
      "source.png",
    );
    form.set(
      "mask",
      new Blob([new Uint8Array(mask)], { type: "image/png" }),
      "mask.png",
    );
    form.set("prompt", edit.prompt);
    form.set("quality", "medium");
    form.set("async", "true");
    if (!approval) {
      const key = this.key;
      const quote = await this.request(endpoint + "?dry_run=true", form);
      if (
        !key ||
        key !== this.key ||
        !Number.isSafeInteger(quote.usd_micros) ||
        quote.usd_micros < 0
      )
        throw new Problem("No valid price. Request a new quote.");
      this.offer = {
        id: randomUUID(),
        source: id,
        command,
        until: Date.now() + 120000,
      };
      return {
        approval: this.offer.id,
        usd: quote.usd_micros / 1000000,
        credits: Number.isSafeInteger(quote.credit_millis)
          ? quote.credit_millis / 1000
          : null,
      };
    }
    const offer = this.offer;
    if (
      !offer ||
      offer.id !== approval ||
      offer.source !== id ||
      offer.command !== command ||
      offer.until < Date.now()
    )
      throw new Problem("Quote changed or expired. Request another.");
    this.offer = undefined;
    db.prepare(
      "INSERT INTO submission(id,source,proposal,state) VALUES (?,?,?,'sending')",
    ).run(approval, id, command);
    try {
      const response = await this.request(endpoint, form);
      if (typeof response.generation_id !== "string" || !response.generation_id)
        throw Error();
      db.prepare(
        "UPDATE submission SET state='pending',receipt=? WHERE id=?",
      ).run(response.generation_id, approval);
      return { job: approval };
    } catch (error) {
      if (error instanceof Rejected) {
        db.prepare("UPDATE submission SET state='failed' WHERE id=?").run(
          approval,
        );
        throw error;
      }
      throw new Problem(
        "Submission unconfirmed. Check Ideogram before trying again to avoid a second charge.",
      );
    }
  }
  async poll(db: DatabaseSync, id: string, job: string) {
    const row = db
      .prepare("SELECT * FROM submission WHERE id=? AND source=?")
      .get(job, id);
    if (!row) throw new Problem("Unknown job.");
    if (row.result) return { child: row.result };
    if (row.state !== "pending")
      throw new Problem(
        "Check your Ideogram account before submitting a new edit.",
      );
    const status = await this.request(
      api + "generations/" + encodeURIComponent(String(row.receipt)),
    );
    if (status.status === "pending") return { pending: true };
    if (status.status === "failed") {
      db.prepare("UPDATE submission SET state='failed' WHERE id=?").run(job);
      throw new Problem("Ideogram could not complete this edit.");
    }
    const item = status.data?.[0];
    if (
      status.status !== "completed" ||
      !item?.url ||
      item.is_image_safe === false
    )
      throw new Problem("No usable output. Check the original job.");
    const url = new URL(item.url);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)ideogram\.ai$/.test(url.hostname) ||
      url.port
    )
      throw new Problem("Unexpected download location.");
    const result = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!result.ok || !result.body)
      throw new Problem("Could not retrieve output. Check the same job again.");
    let size = 0;
    const chunks: Uint8Array[] = [];
    for await (const chunk of result.body) {
      size += chunk.length;
      if (size > 50000000) throw new Problem("Output too large.");
      chunks.push(chunk);
    }
    return commitEdit(
      db,
      id,
      JSON.parse(String(row.proposal)),
      Buffer.concat(chunks),
      job,
    );
  }
}
