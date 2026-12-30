import { Codex } from "./Codex.tsx";
import React, { useState, useEffect } from "react";
import { call, type Edit } from "./client.ts";
type Props = {
  id: string;
  edit: Edit;
  change: (data: Partial<Edit>) => void;
  complete: (id: string) => void;
  jobs: { id: string; state: string }[];
  report: (text: string) => void;
};
export function Connections({
  id,
  edit,
  change,
  complete,
  jobs,
  report,
}: Props) {
  const [inspect, setInspect] = useState<{
    url: string;
    mask: boolean;
    edit: Edit;
  }>();
  useEffect(
    () => () => {
      if (inspect) URL.revokeObjectURL(inspect.url);
    },
    [inspect],
  );
  const [suggestion, suggest] = useState("");
  const [key, setKey] = useState("");
  const [connected, setConnected] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [include, setInclude] = useState(false);
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState<{
    approval: string;
    usd: number;
    credits: number | null;
    edit: Edit;
  }>();
  const [pending, setPending] = useState(
    jobs.filter((j) => j.state === "pending").map((j) => j.id),
  );
  const [unknown, setUnknown] = useState(
    jobs.some((j) => j.state === "sending"),
  );
  async function run(task: () => Promise<void>) {
    setBusy(true);
    report("");
    try {
      await task();
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function status() {
    const s = await call("status", id);
    setConnected(s.connected);
    setModels(s.models);
    setModel(s.models[0] || "");
  }
  useEffect(() => {
    void run(status);
    const check = () => void run(status);
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);
  useEffect(() => {
    setQuote(undefined);
  }, [edit]);
  async function poll(job: string) {
    const result = await call("poll", id, { job });
    if (result.child) complete(result.child);
    else
      report(
        "Still rendering. You can close the editor and check again later.",
      );
  }
  return (
    <fieldset disabled={busy} className="connections">
      <legend>Image edit</legend>
      <textarea
        aria-label="Edit instruction"
        placeholder="Describe what should change…"
        maxLength={2000}
        value={edit.prompt}
        onChange={(e) => {
          suggest("");
          change({ prompt: e.target.value });
        }}
      />
      <div className="codex-box">
        <b>Codex</b>
        <Codex id={id} prompt={edit.prompt} edit={edit} open={complete} />
      </div>
      <details>
        <summary>ChatGPT assistant</summary>
        <p>
          Refine your text with an eligible ChatGPT plan. Rendering uses
          separate credits.
        </p>
        {!models.length ? (
          <button
            onClick={() => {
              const tab = window.open("about:blank", "_blank");
              if (tab) tab.opener = null;
              void run(async () => {
                const { url } = await call("login", id);
                if (tab) tab.location.href = url;
                else location.href = url;
              });
            }}
          >
            Continue with ChatGPT
          </button>
        ) : (
          <>
            <select
              aria-label="Assistant model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => setInclude(e.target.checked)}
              />{" "}
              Share image preview too
            </label>
            <button
              disabled={!edit.prompt.trim()}
              onClick={() =>
                run(async () => {
                  const response = await call("assist", id, {
                    prompt: edit.prompt,
                    model,
                    include,
                  });
                  suggest(response.prompt);
                })
              }
            >
              Send to ChatGPT
            </button>
            {suggestion && (
              <>
                <p>{suggestion}</p>
                <button
                  onClick={() => {
                    change({ prompt: suggestion });
                    suggest("");
                  }}
                >
                  Use suggestion
                </button>
                <button onClick={() => suggest("")}>Dismiss</button>
              </>
            )}
            <button
              onClick={() =>
                run(async () => {
                  await call("logout", id);
                  await status();
                })
              }
            >
              Disconnect ChatGPT
            </button>
          </>
        )}
      </details>
      <h3>Ideogram · Precise Edit</h3>
      {connected ? (
        <button
          onClick={() =>
            run(async () => {
              await call("connect", id, { key: "" });
              setQuote(undefined);
              await status();
            })
          }
        >
          Disconnect Ideogram
        </button>
      ) : (
        <>
          <input
            type="password"
            autoComplete="off"
            aria-label="Ideogram API key"
            placeholder="Workspace API key"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button
            disabled={!key.trim()}
            onClick={() =>
              run(async () => {
                await call("connect", id, { key });
                setKey("");
                await status();
              })
            }
          >
            Use key for this session
          </button>
        </>
      )}
      {unknown && (
        <p role="alert">
          Unconfirmed submission. Check Ideogram before paying again.
        </p>
      )}
      {pending.map((job) => (
        <button
          key={job}
          disabled={!connected}
          onClick={() => run(() => poll(job))}
        >
          Check render · {job.slice(0, 6)}
        </button>
      ))}
      <p>
        Requesting a quote sends the full image, selection and prompt to
        Ideogram. Protected pixels are included.
      </p>
      <div className="row">
        {[false, true].map((mask) => (
          <button
            key={String(mask)}
            disabled={!edit.mask || !edit.prompt.trim()}
            onClick={() =>
              run(async () => {
                setInspect({
                  url: await call("outbound", id, { edit, mask }),
                  edit,
                  mask,
                });
              })
            }
          >
            {mask ? "View mask" : "View input"}
          </button>
        ))}
      </div>
      {inspect?.edit === edit && (
        <>
          <img className="thumb" alt="Outgoing PNG" src={inspect.url} />
          {inspect.mask && <p>White stays protected. Black can change.</p>}
        </>
      )}
      <button
        disabled={!connected || !edit.mask || !edit.prompt.trim()}
        onClick={() =>
          run(async () => {
            setQuote({ ...(await call("quote", id, { edit })), edit });
          })
        }
      >
        Share and get quote
      </button>
      {quote && quote.edit === edit && (
        <>
          <p>
            One render · USD {quote.usd}{" "}
            {quote.credits !== null ? " · " + quote.credits + " credits" : ""}.
            Price can change. Purchased credits may be used.
          </p>
          <button
            className="primary"
            onClick={() =>
              run(async () => {
                setQuote(undefined);
                try {
                  const { job } = await call("submit", id, {
                    edit,
                    approval: quote.approval,
                  });
                  setPending((prev) => [...prev, job]);
                  report("Submitted. Check the render to import it.");
                } catch (e) {
                  if ((e as Error).message.includes("unconfirmed"))
                    setUnknown(true);
                  throw e;
                }
              })
            }
          >
            Confirm paid edit
          </button>
        </>
      )}
      {busy && <p role="status">Connecting…</p>}
    </fieldset>
  );
}
