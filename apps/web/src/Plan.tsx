import React, { useEffect, useState } from "react";
import { call } from "./client.ts";
import "./plan.css";
type Props = { id?: string; prompt: string; apply: (text: string) => void };
export function Plan({ id = "", prompt, apply }: Props) {
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [include, setInclude] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [suggestion, suggest] = useState<{ text: string; original: string }>();
  async function status() {
    const s = await call("status", id);
    setModels(s.models);
    setModel((previous) =>
      s.models.includes(previous) ? previous : s.models[0] || "",
    );
    if (s.models.length) setWaiting(false);
  }
  useEffect(() => {
    const check = () =>
      void status().catch(() =>
        setError("Could not check ChatGPT access. Reload the workspace."),
      );
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [id]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(
      () => void status().catch(() => setWaiting(false)),
      2500,
    );
    const stop = setTimeout(() => setWaiting(false), 300000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [waiting]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
      await status().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  function login() {
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      setError("Allow the sign-in window and try again.");
      return;
    }
    tab.opener = null;
    void run(async () => {
      try {
        const { url } = await call("login", id);
        tab.location.href = url;
        setWaiting(true);
      } catch (error) {
        tab.close();
        throw error;
      }
    });
  }
  return (
    <details className="plan">
      <summary>
        ChatGPT plan{" "}
        <span>
          {models.length ? "Connected" : waiting ? "Signing in…" : "Sign in"}
        </span>
      </summary>
      <fieldset disabled={busy}>
        {!models.length ? (
          <>
            <p>
              Eligible Plus and Pro accounts can refine prompts here. Sign in
              and approve plan usage. Image generation runs separately in Codex.
            </p>
            <button onClick={login}>
              {waiting ? "Restart sign-in" : "Continue with ChatGPT"}
            </button>
          </>
        ) : (
          <>
            <p>
              Uses your ChatGPT plan or available credits to suggest wording.
              Review before applying.
            </p>
            <select
              aria-label="Assistant model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            {id && (
              <label>
                <input
                  type="checkbox"
                  checked={include}
                  onChange={(e) => setInclude(e.target.checked)}
                />{" "}
                Share image preview too
              </label>
            )}
            <button
              disabled={!prompt.trim() || !model}
              onClick={() =>
                run(async () => {
                  suggest(undefined);
                  const result = await call("assist", id, {
                    model,
                    prompt,
                    include: !!id && include,
                  });
                  suggest({ text: result.prompt, original: prompt });
                })
              }
            >
              {busy ? "Working…" : "Refine with ChatGPT"}
            </button>
            {suggestion && suggestion.original === prompt && (
              <div className="proposal">
                <p>{suggestion.text}</p>
                <div className="row">
                  <button
                    onClick={() => {
                      apply(suggestion.text);
                      suggest(undefined);
                    }}
                  >
                    Use suggestion
                  </button>
                  <button onClick={() => suggest(undefined)}>Dismiss</button>
                </div>
              </div>
            )}
            <a
              href="https://chatgpt.com/settings/usage"
              target="_blank"
              rel="noreferrer"
            >
              Manage usage ↗
            </a>
            <button
              onClick={() =>
                run(async () => {
                  suggest(undefined);
                  setInclude(false);
                  await call("logout", id);
                  await status();
                })
              }
            >
              Disconnect ChatGPT
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </details>
  );
}
