import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  appleEnabled,
  emptyBrief,
  skills,
  shotDirection,
  type ProjectBrief,
  type ShotDirection,
} from "../../../packages/storage/src/mockup.ts";
import { call, type Item } from "./client.ts";
import type { Guide } from "./References.tsx";
import "./projectBrief.css";

const Context = createContext(emptyBrief);
const Decisions = createContext<Record<string, string>>({});
export const useDecisions = () => useContext(Decisions);
export const useBrief = () => useContext(Context);
export const devices = ["Phone", "Tablet", "Laptop", "Monitor"];
export function devicePrompt(value: string, device: string) {
  const rest = value.replace(
    /^(?:phone|tablet|laptop|monitor) mockup\.\s*/i,
    "",
  );
  const next = device + " mockup. " + rest;
  return next.length > 2000 ? value : next;
}
export function BriefProvider({
  ready,
  children,
}: {
  ready: boolean;
  children: ReactNode;
}) {
  const [brief, set] = useState(emptyBrief);
  const [tags, tag] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!ready) return;
    let disposed = false;
    const load = () =>
      void call("direction", "")
        .then(({ projectBrief: b, decisions, active }) => {
          if (disposed) return;
          const nextTags = Object.fromEntries(
            decisions.map((d: { id: string; state: string }) => [
              d.id,
              d.state,
            ]),
          );
          if (active) nextTags[active] = "current";
          tag(nextTags);
          set((previous) => (previous.revision > b.revision ? previous : b));
        })
        .catch(() => {});
    load();
    window.addEventListener("focus", load);
    window.addEventListener("brief-saved", load);
    return () => {
      disposed = true;
      window.removeEventListener("focus", load);
      window.removeEventListener("brief-saved", load);
    };
  }, [ready]);
  return (
    <Decisions.Provider value={tags}>
      <Context.Provider value={brief}>{children}</Context.Provider>
    </Decisions.Provider>
  );
}
export function BriefSettings() {
  const brief = useBrief();
  const [draft, set] = useState(brief);
  const [open, show] = useState(false);
  const [error, report] = useState("");
  const [loaded, mark] = useState(false);
  const [busy, wait] = useState(false);

  const trigger = useRef<HTMLButtonElement>(null);
  const [sample, choose] = useState("Phone");
  const preview = shotDirection(draft, sample + " mockup", []);
  function close() {
    show(false);
    trigger.current?.focus();
  }
  async function begin() {
    if (open) {
      close();
      return;
    }
    report("");
    mark(false);
    show(true);
    wait(true);
    try {
      set(await call("project-brief", ""));
      mark(true);
    } catch {
      report("Could not load project brief. Reopen to retry.");
    } finally {
      wait(false);
    }
  }
  async function save() {
    wait(true);
    report("");
    try {
      const saved = await call("save-brief", "", draft);
      set(saved);
      window.dispatchEvent(new Event("brief-saved"));
      close();
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const apple = appleEnabled(brief);
  return (
    <div
      className="briefAnchor"

      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <button
        ref={trigger}
        className="briefTrigger"
        aria-expanded={open}
        aria-label="Project brief"
        onClick={begin}
      >
        {apple ? "Apple · " : ""}Brief {open ? "⌃" : "⌄"}
      </button>
      {open && (
        <div
          className="briefPanel nodrag nopan nowheel"
          role="region"
          aria-label="Project brief settings"
        >
          <div className="briefHeader">
            <strong>Project brief</strong>
            <button aria-label="Close brief" onClick={close}>
              ×
            </button>
          </div>
          <p>
            Applies to new local and Codex shots in this folder. Queued shots
            keep their original instructions.
          </p>
          <fieldset disabled={busy || !loaded}>
            <label>
              Device family
              <select
                value={draft.hardware}
                onChange={(e) =>
                  set({
                    ...draft,
                    hardware: e.target.value as ProjectBrief["hardware"],
                  })
                }
              >
                <option value="auto">Follow the brief</option>
                <option value="apple">Apple mockups</option>
                <option value="neutral">Unbranded devices</option>
              </select>
            </label>
            <label>
              Art direction
              <textarea
                rows={3}
                maxLength={800}
                placeholder="Warm daylight, pale limestone and soft shadows. Keep every product label intact."
                value={draft.notes}
                onChange={(e) => set({ ...draft, notes: e.target.value })}
              />
            </label>
            {skills.map((s) => (
              <label key={s.key} className="briefRule">
                <input
                  type="checkbox"
                  checked={draft[s.key]}
                  onChange={(e) => set({ ...draft, [s.key]: e.target.checked })}
                />
                <div>
                  {s.name}
                  <small>{s.detail}</small>
                </div>
              </label>
            ))}
            <details>
              <summary>Preview a device prompt</summary>
              <select
                aria-label="Example device"
                value={sample}
                onChange={(e) => choose(e.target.value)}
              >
                {devices.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <p>{preview.direction}</p>
            </details>
            {error && <p role="alert">{error}</p>}
            <div className="briefFooter">
              <button
                onClick={() => set({ ...emptyBrief, revision: draft.revision })}
              >
                Reset
              </button>
              <button className="saveBrief" onClick={save}>
                Save brief
              </button>
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
}
export function ShotPreview({
  prompt,
  guides = [],
  snapshot,
  items = [],
}: {
  prompt: string;
  guides?: Guide[];
  snapshot?: ShotDirection;
  items?: Item[];
}) {
  const profile = useBrief();
  const result =
    snapshot ??
    shotDirection(
      profile,
      prompt,
      guides.map((g) => {
        const asset = items.find((i) => i.id === g.id);
        return { ...g, width: asset?.width, height: asset?.height };
      }),
    );
  if (!result.direction) return null;
  return (
    <details className="shotPreview nowheel nodrag nopan">
      <summary>
        {snapshot
          ? "Original direction"
          : result.devices.join(" + ") || "Shot guidance"}
      </summary>
      <div>
        <b>{snapshot ? "Used for this shot" : "Added to the prompt"}</b>
        <p>{result.direction}</p>
        {result.checks.length > 0 && (
          <>
            <b>Review</b>
            <ul>
              {result.checks.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
