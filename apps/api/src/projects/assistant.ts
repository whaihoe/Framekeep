import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { Problem } from "../../../../packages/storage/src/render.ts";
import type { DatabaseSync } from "node:sqlite";

const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const scopes =
  "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const random = () => randomBytes(32).toString("base64url");
type Account = {
  token: string;
  refresh: string;
  expiry: number;
  client: string;
  sub: string;
};
async function discovery() {
  const metadata = await (
    await fetch(issuer + "/.well-known/openid-configuration", {
      signal: AbortSignal.timeout(10000),
    })
  ).json();
  if (
    metadata.issuer !== issuer ||
    new URL(metadata.jwks_uri).origin !== issuer
  )
    throw new Problem("Unexpected identity provider.");
  return metadata;
}
async function exchange(fields: Record<string, string>) {
  const res = await fetch(issuer + "/api/accounts/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ ...fields, resource }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json();
  if (!res.ok || !body.access_token || !body.expires_in)
    throw new Problem("Reconnect ChatGPT to continue.");
  return body;
}
export class Assistant {
  account?: Account;
  pending?: {
    state: string;
    nonce: string;
    verifier: string;
    uri: string;
    expires: number;
  };
  models: string[] = [];
  begin(db: DatabaseSync, origin: string) {
    const state = random(),
      nonce = random(),
      verifier = random();
    const uri = origin + "/api/images/callback";
    this.pending = {
      state,
      nonce,
      verifier,
      uri,
      expires: Date.now() + 300000,
    };
    db.prepare("INSERT OR IGNORE INTO settings VALUES ('host',?)").run(
      randomUUID(),
    );
    const host = String(
      db.prepare("SELECT value FROM settings WHERE name='host'").get()!.value,
    );
    const params = new URLSearchParams({
      client_id: this.account?.client ?? "dynamic_agent_client",
      ext_agent_host_id: host,
      redirect_uri: uri,
      response_type: "code",
      scope: scopes,
      resource,
      state,
      nonce,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    if (!this.account) params.set("agent_name_hint", "Framekeep");
    return issuer + "/api/accounts/authorize?" + params;
  }
  async finish(url: URL) {
    const p = this.pending,
      q = url.searchParams;
    if (
      !p ||
      p.state !== q.get("state") ||
      p.expires < Date.now() ||
      p.uri !== url.origin + url.pathname
    )
      throw new Problem("Sign-in expired.");
    this.pending = undefined;
    const client = this.account?.client ?? q.get("client_id");
    const code = q.get("code");
    if (!client || client === "dynamic_agent_client" || q.has("error") || !code)
      throw new Problem("Sign-in cancelled.");
    const body = await exchange({
      grant_type: "authorization_code",
      client_id: client,
      code,
      code_verifier: p.verifier,
      redirect_uri: p.uri,
    });
    const meta = await discovery();
    const { payload } = await jwtVerify(
      body.id_token,
      createRemoteJWKSet(new URL(meta.jwks_uri)),
      { issuer, audience: client, requiredClaims: ["exp", "sub", "nonce"] },
    );
    if (
      !payload.sub ||
      payload.nonce !== p.nonce ||
      (this.account && this.account.sub !== payload.sub) ||
      !body.scope?.split(" ").includes("chatgpt.tokens.use.direct")
    )
      throw new Problem("ChatGPT plan use was not granted.");
    const res = await fetch(resource + "/models", {
      headers: { Authorization: "Bearer " + body.access_token },
      signal: AbortSignal.timeout(15000),
    });
    const catalog = await res.json();
    const models = (catalog.models ?? [])
      .filter((m: { visibility: string }) => m.visibility === "list")
      .map((m: { slug: string }) => m.slug);
    if (!models.length)
      throw new Problem("No eligible ChatGPT models available.");
    this.models = models;
    this.account = {
      client,
      sub: payload.sub,
      token: body.access_token,
      refresh: body.refresh_token,
      expiry: Date.now() + body.expires_in * 1000,
    };
  }
  async disconnect() {
    const old = this.account;
    this.account = undefined;
    this.pending = undefined;
    this.models = [];
    if (!old?.refresh) return;
    const meta = await discovery();
    if (new URL(meta.revocation_endpoint).origin !== issuer)
      throw new Problem("Check connected apps in ChatGPT.");
    const res = await fetch(meta.revocation_endpoint, {
      method: "POST",
      redirect: "error",
      body: new URLSearchParams({
        token: old.refresh,
        token_type_hint: "refresh_token",
        client_id: old.client,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok)
      throw new Problem(
        "Local session cleared. Revoke access in ChatGPT settings.",
      );
  }
  async assist(prompt: string, model: string, preview?: Uint8Array) {
    const account = this.account;
    if (!account || !this.models.includes(model))
      throw new Problem("Connect ChatGPT first.");
    if (Date.now() + 60000 > account.expiry) {
      const next = await exchange({
        grant_type: "refresh_token",
        client_id: account.client,
        refresh_token: account.refresh,
      });
      account.token = next.access_token;
      account.refresh = next.refresh_token ?? account.refresh;
      account.expiry = Date.now() + next.expires_in * 1000;
    }
    const content: object[] = [{ type: "input_text", text: prompt }];
    if (preview)
      content.push({
        type: "input_image",
        image_url:
          "data:image/png;base64," + Buffer.from(preview).toString("base64"),
      });
    const response = await fetch(resource + "/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + account.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: [{ role: "user", content }],
        instructions:
          "Rewrite this instruction as one precise image edit prompt under 1500 characters. Only describe the intended change. Return plain text. Do not claim an edit happened.",
        store: false,
        stream: true,
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok || !response.body)
      throw new Problem(
        "Assistant unavailable. Check plan usage or reconnect.",
      );
    return readPlan(response.body);
  }
}
export async function readPlan(stream: ReadableStream<Uint8Array>) {
  let pending = "",
    text = "";
  const decoder = new TextDecoder();
  for await (const bytes of stream) {
    const chunk = decoder.decode(bytes, { stream: true });
    const lines = (pending + chunk).split(/\r?\n/);
    pending = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const event = JSON.parse(line.slice(5));
      if (event.type === "response.output_text.delta") text += event.delta;
      if (event.type === "response.completed" && text.trim())
        return text.trim().slice(0, 2000);
      if (
        ["response.failed", "response.incomplete", "error"].includes(event.type)
      )
        throw new Problem(
          "Assistant stopped. Check plan limits. Your draft is unchanged.",
        );
    }
  }
  throw new Problem("Incomplete assistant response. Your draft is unchanged.");
}
