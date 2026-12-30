import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { Assistant } from "../apps/api/src/projects/assistant.ts";
import { openProject } from "../packages/storage/src/project.ts";

test("sign-in validates consent, discovers eligible models and stops when refresh drops plan access", async (t) => {
  const db = openProject(":memory:");
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    db.close();
  });
  const auth = new Assistant();
  const issuer = "https://auth.openai.com";
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = await exportJWK(publicKey);
  const plan = "chatgpt.tokens.use.direct";
  let nonce = "",
    scope = "openid",
    models = 0;
  globalThis.fetch = async (url, options) => {
    switch (String(url)) {
      case issuer + "/.well-known/openid-configuration":
        return Response.json({ issuer, jwks_uri: issuer + "/keys" });
      case issuer + "/keys":
        return Response.json({ keys: [{ ...jwk, alg: "ES256", kid: "test" }] });
      case issuer + "/api/accounts/oauth/token": {
        const fields = new URLSearchParams(String(options?.body));
        const token = await new SignJWT({ nonce })
          .setProtectedHeader({ alg: "ES256", kid: "test" })
          .setSubject("user")
          .setIssuer(issuer)
          .setAudience("client")
          .setIssuedAt()
          .setExpirationTime("5m")
          .sign(privateKey);
        return Response.json({
          token_type: "Bearer",
          access_token: "test-access",
          refresh_token: "test-refresh",
          id_token: token,
          expires_in: 40,
          scope:
            fields.get("grant_type") === "refresh_token" ? "openid" : scope,
        });
      }
      case "https://api.openai.com/v1/models":
        models++;
        return Response.json({
          models: [
            { slug: "eligible", visibility: "list" },
            { slug: "hidden", visibility: "hide" },
          ],
        });
      default:
        throw Error("Unexpected network request");
    }
  };
  function callback() {
    const start = new URL(auth.begin(db, "http://127.0.0.1:5173"));
    nonce = start.searchParams.get("nonce")!;
    const url = new URL(start.searchParams.get("redirect_uri")!);
    url.search = new URLSearchParams({
      code: "test",
      state: start.searchParams.get("state")!,
      client_id: "client",
    }).toString();
    return url;
  }
  await assert.rejects(auth.finish(callback()), /not granted/);
  assert.equal(models, 0);
  scope += " " + plan;
  const response = callback();
  await auth.finish(response);
  assert.deepEqual(auth.models, ["eligible"]);
  await assert.rejects(auth.finish(response), /expired/);
  await assert.rejects(auth.assist("hello", "eligible"), /permission expired/);
  assert.deepEqual(auth.models, []);
});
