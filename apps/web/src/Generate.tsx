import React, { useEffect, useRef, useState } from "react";
import { call } from "./client.ts";

export function Generate({ done }: { done: (child?: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [prompt, setPrompt] = useState("");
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
      <h2>Generate an image</h2>
      <p>Comfy Router · Nano Banana 2 · Square</p>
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
        Only the prompt goes to the renderer. Your key is used for this request.
        Check{" "}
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
    </dialog>
  );
}
