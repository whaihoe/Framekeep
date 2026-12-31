import React, {
  useEffect,
  useState,
  useRef,
  useContext,
  createContext,
} from "react";
import { call, type Edit } from "./client.ts";
import type { Brief } from "./References.tsx";
import { normalizeMentions, directed } from "./quickBrief.ts";
import "./local.css";

type Job = Brief & {
  request: string;
  parent: string;
  position?: { x: number; y: number };
};
function preference(key: string, defaultValue: string) {
  try {
    return localStorage.getItem("framekeep:" + key) || defaultValue;
  } catch {
    return defaultValue;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem("framekeep:" + key, value);
  } catch {}
}
export function useLocal(ready: boolean, refresh: () => void) {
  const [local, select] = useState(
    () => preference("engine", "local") === "local",
  );
  const [size, resize] = useState(() => preference("size", "square"));
  const [port, update] = useState(() => preference("port", "8188"));
  const [note, report] = useState("");
  const [job, setJob] = useState<Job>();
  const [busy, wait] = useState(false);
  const [completed, finish] = useState<{ request: string; child?: string }>();
  const [status, setStatus] = useState("");
  const sending = useRef(false);
  const setLocal = (v: boolean) => {
    select(v);
    remember("engine", v ? "local" : "codex");
    report("");
  };
  const setSize = (s: string) => {
    resize(s);
    remember("size", s);
  };
  const setPort = (s: string) => {
    update(s);
    report("");
  };
  async function recover() {
    const current = await call("local-active", "");
    if (current.request) {
      select(true);
      update(String(current.port));
      setJob(current);
      setStatus("Checking local render…");
    }
  }
  useEffect(() => {
    if (ready)
      void recover().catch(() =>
        report("Could not check local renders. Reload to reconnect."),
      );
  }, [ready]);
  useEffect(() => {
    if (!job) return;
    let disposed = false;
    let timer: number;
    async function poll(request: string) {
      try {
        const r = await call("local-poll", "", { request });
        if (disposed) return;
        if (r.child || r.status === "failed" || r.status === "cancelled") {
          setJob(undefined);
          finish({ request, child: r.child });
          report(
            r.child
              ? ""
              : r.status === "failed"
                ? "Render failed. Check the ComfyUI console and model memory."
                : "Local render cancelled.",
          );
          if (r.child) refresh();
          return;
        }
        setStatus(
          r.status === "queued"
            ? "Waiting in ComfyUI · " + r.place
            : r.status === "rendering"
              ? "Rendering locally…"
              : "Waiting for confirmation. Check ComfyUI before trying again.",
        );
      } catch (e) {
        if (!disposed) setStatus((e as Error).message);
      }
      if (!disposed) timer = window.setTimeout(() => void poll(request), 2400);
    }
    void poll(job.request);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [job?.request]);
  function checkedPort() {
    const value = Number(port);
    if (!Number.isInteger(value) || value < 1024 || value > 65535)
      throw Error("Use a port between 1024 and 65535.");
    return value;
  }
  async function check() {
    wait(true);
    report("");
    try {
      const r = await call("local-check", "", { port: checkedPort() });
      remember("port", port);
      report("Models found · " + r.models.unet);
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function start(
    brief: Brief,
    parent = "",
    edit?: Edit,
    position?: Job["position"],
  ) {
    if (job || sending.current || busy) return;
    sending.current = true;
    wait(true);
    report("");
    const prompt = normalizeMentions(brief.prompt).trim();
    const data = {
      request: crypto.randomUUID(),
      parent,
      prompt,
      references: directed(brief.references, prompt),
      position,
    };
    try {
      await call("local-start", parent, {
        ...data,
        edit,
        port: checkedPort(),
        size,
      });
      remember("port", port);
      remember("engine", "local");
      select(true);
      setJob(data);
      setStatus("Starting local render…");
      return data.request;
    } catch (e) {
      report((e as Error).message);
      await recover().catch(() => {});
    } finally {
      sending.current = false;
      wait(false);
    }
  }
  async function cancel() {
    if (!job) return;
    wait(true);
    try {
      const result = await call("local-cancel", "", { request: job.request });
      finish({ request: job.request, child: result.child });
      setJob(undefined);
      if (result.child) refresh();
      else
        report(
          result.stopped
            ? "Render cancelled."
            : "Detached. ComfyUI may still finish this render.",
        );
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return {
    job,
    completed,
    local,
    setLocal,
    port,
    setPort,
    size,
    setSize,
    start,
    status,
    note,
    check,
    cancel,
    busy,
  };
}
export const LocalContext = createContext<ReturnType<typeof useLocal>>(null!);
export const useEngine = () => useContext(LocalContext);
export function LocalControls({
  compact = false,
  edit = false,
}: {
  compact?: boolean;
  edit?: boolean;
}) {
  const l = useEngine();
  return (
    <div className="localControls">
      {!compact && (
        <p>
          FLUX.2 Klein 4B · This computer only. ComfyUI saves inputs and results
          in its own folders. Screens marked Local stay in Framekeep.
        </p>
      )}
      <div className="localOptions">
        {!edit && (
          <select
            aria-label="Local image size"
            value={l.size}
            onChange={(e) => l.setSize(e.target.value)}
            disabled={l.busy || !!l.job}
          >
            <option value="square">Square · 768 × 768</option>
            <option value="portfolio">Portfolio · 1024 × 720</option>
            <option value="portrait">Portrait · 720 × 1024</option>
          </select>
        )}
        <label>
          Port{" "}
          <input
            aria-label="ComfyUI port"
            value={l.port}
            disabled={l.busy || !!l.job}
            onChange={(e) => l.setPort(e.target.value)}
            inputMode="numeric"
            maxLength={5}
          />
        </label>
        {!compact && (
          <button type="button" disabled={l.busy || !!l.job} onClick={l.check}>
            Check connection
          </button>
        )}
      </div>
      {!l.job && l.note && <small role="status">{l.note}</small>}
    </div>
  );
}
export function LocalStatus() {
  const l = useEngine();
  if (!l.job) return null;
  return (
    <div className="localStatus">
      <span role="status">{l.status}</span>
      <button type="button" disabled={l.busy} onClick={l.cancel}>
        Cancel render
      </button>
    </div>
  );
}
export function LocalEdit({
  edit,
  id,
  complete,
}: {
  edit: Edit;
  id: string;
  complete: (id: string) => void;
}) {
  const l = useEngine();
  const own = useRef("");
  useEffect(() => {
    if (l.completed?.child && l.completed.request === own.current)
      complete(l.completed.child);
  }, [l.completed]);
  return (
    <div className="codex-box">
      <b>Local ComfyUI</b>
      <p>
        Uses this image and the guides above. Paint Keep to restore those pixels
        after rendering. Without a selection the whole image can change.
      </p>
      <LocalControls edit />
      <LocalStatus />
      <button
        className="primary"
        type="button"
        disabled={!!l.job || l.busy || !edit.prompt.trim()}
        onClick={async () => {
          own.current =
            (await l.start(
              { prompt: edit.prompt, references: edit.guides ?? [] },
              id,
              edit,
            )) ?? "";
        }}
      >
        Render local edit
      </button>
    </div>
  );
}
