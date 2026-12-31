import { References, type Brief } from "./References.tsx";
import type { Item } from "./client.ts";
import { Requests } from "./Direction.tsx";
import { Plan } from "./Plan.tsx";
import { Codex } from "./Codex.tsx";
import { Icon } from "./Icon.tsx";
import React, { useEffect, useRef, useState } from "react";
import { call } from "./client.ts";

export function Generate({
  done,
  items,
  initial,
  refresh,
}: {
  items: Item[];
  initial: Brief;
  refresh: () => Promise<void>;
  done: (child?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [codex, setCodex] = useState(true);
  const [prompt, setPrompt] = useState(initial.prompt);
  const [references, setReferences] = useState(initial.references);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    dialog.current!.showModal();
    void call("recent", "")
      .then(({ pending }) => {
        if (pending.length)
          setWarning(
            "Check unconfirmed Comfy requests before submitting again: " +
              pending.join(", "),
          );
      })
      .catch(() => setWarning("Could not load the queue."));
  }, []);
  async function submit() {
    setBusy(true);
    setConfirmed(false);
    try {
      const { child } = await call("generate", "", {
        request: crypto.randomUUID(),
        prompt,
        key,
        confirmed,
      });
      done(child);
    } catch (e) {
      setWarning((e as Error).message);
    } finally {
      setBusy(false);
      setKey("");
    }
  }
  return (
    <dialog
      className="generate"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) done();
      }}
    >
      <h2>
        <Icon name="spark" /> Generate an image
      </h2>
      <div className="switch">
        <button
          disabled={busy}
          aria-pressed={codex}
          onClick={() => setCodex(true)}
        >
          Codex
        </button>
        <button
          disabled={busy}
          aria-pressed={!codex}
          title={
            references.length
              ? "Remove image references to use this text-only provider"
              : undefined
          }
          onClick={() => {
            if (!references.length) setCodex(false);
            else
              setWarning(
                "Comfy Router accepts text only. Remove references to switch.",
              );
          }}
        >
          Comfy Router
        </button>
      </div>
      {codex && warning && <p role="alert">{warning}</p>}
      {codex && (
        <References
          items={items}
          brief={{ references, prompt }}
          refresh={refresh}
          update={(next) => {
            setReferences(next.references);
            setPrompt(next.prompt);
            setWarning("");
          }}
        />
      )}
      {!codex && <p>Comfy Router · Nano Banana 2 · Square</p>}
      {codex && (
        <div className="presets" aria-label="Portfolio scenes">
          {["Monitor", "Tablet", "Phone"].map((device, i) => (
            <button
              key={device}
              onClick={() =>
                setPrompt(
                  "Editorial portfolio photo, landscape 64:45 with a centered 16:9 safe area. A " +
                    [
                      "16:10 desktop monitor",
                      "4:3 landscape tablet",
                      "modern 9:19.5 portrait phone with thin bezels and a pill-shaped Dynamic Island above the site navigation",
                    ][i] +
                    " in soft directional light, tactile materials and realistic shadows. Keep all four glass corners visible in a subtle three-quarter view. Leave the screen completely blank and dark. No UI, text or logos. I will map a real screenshot onto the glass. ",
                )
              }
            >
              {device}
            </button>
          ))}
        </div>
      )}
      <textarea
        placeholder="Describe the scene…"
        aria-label="Scene"
        maxLength={2000}
        value={prompt}
        disabled={busy}
        onChange={(e) => {
          setPrompt(e.target.value);
          setConfirmed(false);
        }}
      />
      {codex ? (
        <>
          <p>
            Guide the scene with images or start with a device preset. ChatGPT
            refinement uses the text only.
          </p>
          <Plan prompt={prompt} apply={setPrompt} />
          <Codex references={references} prompt={prompt} open={done} />
          <Requests />
          <button className="cancel" onClick={() => done()}>
            Close
          </button>
        </>
      ) : (
        <>
          <input
            type="password"
            disabled={busy}
            placeholder="Comfy workspace API key"
            aria-label="Comfy workspace API key"
            autoComplete="off"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setConfirmed(false);
            }}
          />
          <p>
            Only the prompt goes to the renderer. Your key is used for this
            request. Check{" "}
            <a
              target="_blank"
              rel="noreferrer"
              href="https://router.comfy.org/pricing"
            >
              current pricing
            </a>{" "}
            before confirming.
          </p>
          {warning && <p role="alert">{warning}</p>}
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{" "}
            Spend workspace credits on one generation
          </label>
          <div className="row">
            <button disabled={busy} onClick={() => done()}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={!confirmed || !key.trim() || !prompt.trim() || busy}
              onClick={submit}
            >
              {busy ? "Generating…" : "Generate"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
