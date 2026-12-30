import React, { useState } from "react";
import { call } from "./client.ts";
import type { Point } from "../../../packages/pixels/src/screen.ts";
export function Inspect({
  id,
  label,
  onMask,
  onScreen,
}: {
  id: string;
  label: string;
  onMask: (mask: string) => Promise<void>;
  onScreen: (corners: Point[]) => void;
}) {
  const [model, choose] = useState(""),
    [models, list] = useState<string[]>([]);
  const [outside, setOutside] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [subject, setSubject] = useState("");
  async function run(task: string) {
    setBusy(true);
    setMessage("");
    try {
      const data = await call("inspect", id, {
        task,
        model,
        consent: true,
        subject: task === "outline" ? subject || label : task,
        outside,
      });
      if (task === "outline") {
        await onMask(data.mask);
        setMessage(
          "Check the green outline. Use Keep or Erase to correct it, or Undo to restore.",
        );
      }
      if (task === "screen") {
        onScreen(data.corners);
        setMessage("Adjust the four corners before saving.");
      }
      if (task === "review") setMessage(data.text);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="checkpoints"
      onToggle={(e) => {
        if (e.currentTarget.open)
          void call("status", id)
            .then((s) => {
              list(s.models);
              choose(s.models[0] || "");
            })
            .catch(() => setMessage("Could not check access."));
      }}
    >
      <summary>AI selection and review</summary>
      {models.length ? (
        <>
          <p>
            Each action shares this saved image’s preview with ChatGPT and uses
            your plan. Suggestions can be inaccurate.
          </p>
          <select
            aria-label="Vision model"
            value={model}
            onChange={(e) => choose(e.target.value)}
          >
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <input
            placeholder={label || "Describe a subject"}
            maxLength={120}
            aria-label="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <label>
            <span>
              <input
                type="checkbox"
                checked={outside}
                onChange={(e) => setOutside(e.target.checked)}
              />{" "}
              Keep the surroundings
            </span>
          </label>
          <button
            disabled={busy || !(subject || label).trim()}
            onClick={() => run("outline")}
          >
            Share and select object
          </button>
          <div className="row">
            <button disabled={busy} onClick={() => run("screen")}>
              Find screen
            </button>
            <button disabled={busy} onClick={() => run("review")}>
              Review image
            </button>
          </div>
        </>
      ) : (
        <p>
          Connect under AI edit → ChatGPT plan, then reopen this panel to select
          an object, locate screen corners or review the saved image.
        </p>
      )}
      <p role="status">{busy ? "Inspecting…" : message}</p>
    </details>
  );
}
