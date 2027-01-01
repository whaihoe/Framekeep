import {
  devices,
  devicePrompt,
  ShotPreview,
  useDecisions,
} from "./ProjectBrief.tsx";
import { LocalStatus, LocalControls, useEngine } from "./Local.tsx";
import React, { useEffect, useRef, useState } from "react";
import {
  Panel,
  useReactFlow,
  useOnSelectionChange,
  type Node,
} from "@xyflow/react";
import { api, call, workspace, type Item } from "./client.ts";
import { handoff } from "./Codex.tsx";
import { connectGuides, directed, normalizeMentions } from "./quickBrief.ts";
import type { Brief } from "./References.tsx";
import "./composer.css";
export const pending = "pending-child";
type Draft = Brief & { position?: { x: number; y: number }; request?: string };
function read(key: string): Draft {
  try {
    const d = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (Array.isArray(d?.references) && typeof d.prompt === "string") return d;
  } catch {}
  return { prompt: "", references: [] };
}
export function useComposer() {
  const key = "framekeep:compose:" + workspace;
  const [draft, set] = useState<Draft>(() => read(key));
  const [message, report] = useState("");
  const pick = useRef<((id: string) => void) | null>(null);
  const [busy, wait] = useState(false);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(draft));
    } catch {}
  }, [draft, key]);
  function attach(ids: string[]) {
    if (busy || draft.request) return;
    if (
      new Set([
        ...draft.references.map((r) => r.id),
        ...ids.filter((id) => id !== pending),
      ]).size > 5
    ) {
      report("Link up to five images. Unlink one to swap it.");
      return;
    }
    set((prev) => {
      const references = connectGuides(
        prev.references,
        ids.filter((id) => id !== pending),
      );
      return references.length === prev.references.length
        ? prev
        : { ...prev, references };
    });
    report("");
  }
  return { pick, draft, set, message, report, busy, wait, attach };
}
type State = ReturnType<typeof useComposer>;
export function Composer({
  state,
  items,
  combine,
}: {
  state: State;
  items: Item[];
  combine: (a: string, b: string) => void;
}) {
  const { draft, set, message, report, busy, wait, attach } = state;
  const { references: refs, prompt, request } = draft;
  const flow = useReactFlow();
  const engine = useEngine();
  const local = engine.local && !request;
  const active = local && !!engine.job;
  const input = useRef<HTMLTextAreaElement>(null);
  const [manual, fallback] = useState("");
  const [mention, at] = useState(-1);
  const ids = refs.map((g) => g.id);
  const key = ids.join(",");
  const frozen = !!request || busy || active || engine.busy;
  const selectRef = useRef(attach);
  selectRef.current = frozen ? () => {} : attach;
  useOnSelectionChange({
    onChange: React.useCallback(({ nodes }: { nodes: Node[] }) => {
      if (nodes.length >= 2) selectRef.current(nodes.map((n) => n.id));
    }, []),
  });
  useEffect(() => {
    const visible = items.filter((i) => ids.includes(i.id));
    if (!visible.length) {
      flow.setNodes((nodes) => nodes.filter((n) => n.id !== pending));
      return;
    }
    const nodes = flow.getNodes().filter((n) => ids.includes(n.id));
    const x = visible.reduce((n, i) => n + i.position.x, 0) / visible.length;
    let y =
      Math.max(
        ...visible.map(
          (i) =>
            i.position.y +
            Math.max(
              225,
              nodes.find((n) => n.id === i.id)?.measured?.height ?? 0,
            ),
        ),
      ) + 100;
    while (
      items.some(
        (i) =>
          Math.abs(i.position.x - x) < 300 && Math.abs(i.position.y - y) < 260,
      )
    )
      y += 310;
    const existing = flow.getNode(pending);
    const node: Node = {
      id: pending,
      type: "output",
      selectable: false,
      draggable: !request && !active,
      ariaLabel: "Pending child",
      position: draft.position ?? existing?.position ?? { x, y },
      className: "pendingShot",
      data: {
        label: (
          <div>
            <b>
              {request
                ? "Queued for Codex"
                : active && engine.job?.position
                  ? "Local render"
                  : "New child"}
            </b>
            <small>
              {refs.length} linked image{refs.length === 1 ? "" : "s"} ·{" "}
              {request || active ? "Awaiting result" : "Drag another line here"}
            </small>
          </div>
        ),
      },
      style: { width: 246, borderRadius: 16 },
    };
    flow.setNodes((all) => [...all.filter((n) => n.id !== pending), node]);
    if ((refs.length > 1 || local) && (!existing || !request)) {
      const frame = requestAnimationFrame(
        () =>
          void flow.fitView({
            nodes: [
              ...(items.length <= 6
                ? flow.getNodes().filter((n) => n.id !== pending)
                : nodes),
              node,
            ],
            padding: {
              top: "80px",
              bottom: active ? "340px" : local ? "285px" : "268px",
              left: "48px",
              right: "48px",
            },
            maxZoom: 1.05,
            duration: window.matchMedia("(prefers-reduced-motion: reduce)")
              .matches
              ? 0
              : 180,
          }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [key, request, flow, active, local]);
  function reset() {
    set({ references: [], prompt: "" });
    report("");
    fallback("");
    at(-1);
    flow.setNodes((all) => all.map((n) => ({ ...n, selected: false })));
  }
  const localId = useRef("");
  useEffect(() => {
    if (engine.job && !engine.job.parent && engine.job.position && !request) {
      localId.current = engine.job.request;
      set({
        prompt: engine.job.prompt,
        references: engine.job.references,
        position: engine.job.position,
      });
    }
  }, [engine.job?.request]);
  useEffect(() => {
    if (
      engine.completed?.child &&
      engine.completed.request === localId.current
    ) {
      reset();
      report("Saved local render to canvas.");
    }
  }, [engine.completed]);
  useEffect(() => {
    if (!request) return;
    let disposed = false;
    const poll = async () => {
      try {
        const result = await call("codex-result", "", { request });
        if (disposed) return;
        if (result.child) {
          reset();
          report("Child saved to the canvas.");
        } else if (result.status === "cancelled") {
          set({ ...draft, request: undefined });
          report("Request closed. Edit and try again.");
        } else if (result.status === "failed")
          report("Candidate needs alignment. Retry the same request in Codex.");
      } catch {
        if (!disposed)
          report("Waiting for a connection. Your request is saved.");
      }
    };
    void poll();
    const timer = setInterval(poll, 2300);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [request]);
  function insert(id: string) {
    const next = connectGuides(refs, [id]);
    const g = next.find((i) => i.id === id);
    if (!g) {
      report("Link up to five images. Unlink one to swap it.");
      return;
    }
    const box = input.current!;
    const start = mention >= 0 ? mention : box.selectionStart;
    const token =
      (start && !/\s$/.test(prompt.slice(0, start)) ? " " : "") +
      "@" +
      g.slot +
      " ";
    set({
      references: next,
      prompt: prompt.slice(0, start) + token + prompt.slice(box.selectionEnd),
    });
    at(-1);
    requestAnimationFrame(() => {
      box.focus();
      box.setSelectionRange(start + token.length, start + token.length);
    });
  }
  async function submit() {
    if (busy || !prompt.trim() || (local && engine.job)) return;
    wait(true);
    report("");
    at(-1);
    try {
      const normalized = normalizeMentions(prompt);
      const position = flow.getNode(pending)?.position;
      if (local) {
        localId.current =
          (await engine.start(
            { prompt: normalized, references: refs },
            "",
            undefined,
            position,
          )) ?? "";
        return;
      }
      const job = request
        ? { request }
        : await call("codex", "", {
            prompt: normalized,
            references: directed(refs, normalized),
            position,
          });
      set({ ...draft, position, request: job.request });
      const text = handoff(job.request, "");
      try {
        await navigator.clipboard.writeText(text);
        report(
          (job.reused ? "Resumed. " : "") +
            "Copied. Send in Codex or ask it to generate this folder’s queued shot.",
        );
      } catch {
        fallback(text);
      }
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    state.pick.current = mention >= 0 && !frozen ? insert : null;
    return () => {
      state.pick.current = null;
    };
  });
  const tags = useDecisions();
  const rank = (id: string) =>
    ids.includes(id)
      ? 5
      : tags[id] === "current"
        ? 4
        : tags[id] === "approved"
          ? 3
          : tags[id] === "reusable"
            ? 2
            : 1;
  const options =
    mention < 0
      ? []
      : items
          .filter(
            (i) =>
              !i.archived &&
              !i.successor &&
              (tags[i.id] !== "rejected" || ids.includes(i.id)) &&
              (refs.length < 5 || ids.includes(i.id)) &&
              i.title
                .toLowerCase()
                .includes(
                  prompt
                    .slice(mention + 1, input.current?.selectionStart)
                    .toLowerCase(),
                ),
          )
          .sort((a, b) => rank(b.id) - rank(a.id));
  return (
    <Panel position="bottom-center" className="composer nodrag nopan nowheel">
      {mention >= 0 && options.length > 0 && (
        <div className="mentionList">
          {options.map((i) => (
            <button key={i.id} onClick={() => insert(i.id)}>
              <img src={api + i.id} alt="" />
              {ids.includes(i.id)
                ? "@" + refs.find((r) => r.id === i.id)?.slot + " · "
                : ""}
              {i.title}{" "}
              {tags[i.id] && tags[i.id] !== "undecided" && (
                <small>{tags[i.id]}</small>
              )}
            </button>
          ))}
        </div>
      )}
      {refs.length > 0 && (
        <div className="shotRefs">
          {refs.map((g) => (
            <div key={g.slot}>
              <button
                title={items.find((i) => i.id === g.id)?.title}
                disabled={frozen}
                onClick={() => insert(g.id)}
              >
                <img src={api + g.id} alt="" />@{g.slot}
              </button>
              <button
                className="screenToggle"
                disabled={frozen}
                aria-pressed={g.role === "Screen"}
                aria-label={"Keep screen @" + g.slot + " local"}
                title="Reserve blank glass and keep this screenshot local"
                onClick={() =>
                  set({
                    ...draft,
                    references: refs.map((r) =>
                      r.id === g.id
                        ? {
                            ...r,
                            role: r.role === "Screen" ? "Guide" : "Screen",
                          }
                        : r,
                    ),
                  })
                }
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <rect x="2" y="3" width="16" height="11" rx="2" />
                  <path d="M10 14v3m-4 0h8" />
                </svg>
                {g.role === "Screen" ? "Local" : null}
              </button>
              {!frozen && (
                <button
                  aria-label={"Unlink @" + g.slot}
                  onClick={() =>
                    set({
                      ...draft,
                      references: refs.filter((i) => i.id !== g.id),
                      prompt: normalizeMentions(prompt).replace(
                        new RegExp("@" + g.slot + "\\b", "g"),
                        "",
                      ),
                    })
                  }
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {refs.length === 2 && !frozen && (
            <button onClick={() => combine(ids[0], ids[1])}>
              Merge / Place
            </button>
          )}
        </div>
      )}
      {!request && (
        <div className="engineRow">
          <select
            aria-label="Generation engine"
            disabled={busy || engine.busy || !!engine.job}
            value={local ? "local" : "codex"}
            onChange={(e) => {
              engine.setLocal(e.target.value === "local");
              report("");
            }}
          >
            <option value="local">Local ComfyUI</option>
            <option value="codex">Codex</option>
          </select>
          {local && <LocalControls compact />}{" "}
          {!frozen && (
            <>
              <select
                aria-label="Add device mockup"
                disabled={prompt.length > 1980}
                value=""
                onChange={(e) => {
                  set({
                    ...draft,
                    prompt: devicePrompt(prompt, e.target.value),
                  });
                  if (local && engine.size === "square")
                    engine.setSize("portfolio");
                  input.current?.focus();
                }}
              >
                <option value="" disabled>
                  + Device
                </option>
                {devices.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <ShotPreview items={items} prompt={prompt} guides={refs} />
            </>
          )}
        </div>
      )}
      <LocalStatus />
      <div className="shotLine">
        <textarea
          aria-label="Child prompt"
          ref={input}
          rows={2}
          readOnly={frozen}
          maxLength={2000}
          placeholder={
            refs.length
              ? "@1 background, @2 monitor, @3 lighting…"
              : "Shift-select images or type @ and click a card…"
          }
          value={prompt}
          onChange={(e) => {
            const v = e.target.value;
            set({ ...draft, prompt: v });
            report("");
            const before = v.slice(0, e.target.selectionStart);
            const match = before.match(/(?:^|\s)@([^\s@]*)$/);
            at(match && !/^\d+$/.test(match[1]) ? before.lastIndexOf("@") : -1);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              at(-1);
              e.currentTarget.blur();
            }
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (mention >= 0 && options.length) insert(options[0].id);
              else if (!frozen) void submit();
            }
          }}
        />
        <button
          className="sendShot"
          title={
            local
              ? "Render with local ComfyUI"
              : "Queue and copy the request to send in Codex"
          }
          disabled={busy || engine.busy || active || !prompt.trim()}
          onClick={submit}
        >
          {local
            ? active
              ? "Rendering…"
              : busy
                ? "Starting…"
                : "Generate"
            : request
              ? "Copy again"
              : busy
                ? "Queuing…"
                : "Generate via Codex"}
        </button>
        {(refs.length > 0 || prompt) && (
          <button
            disabled={busy || active}
            aria-label={request ? "New shot" : "Clear shot"}
            title={request ? "New shot · request remains queued" : "Clear shot"}
            onClick={reset}
          >
            {request ? "+" : "×"}
          </button>
        )}
      </div>
      {manual && (
        <textarea
          aria-label="Copy handoff"
          readOnly
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
      {message && <small role="status">{message}</small>}
    </Panel>
  );
}
