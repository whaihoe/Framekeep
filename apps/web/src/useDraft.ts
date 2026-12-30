import { useEffect, useRef, useState } from "react";
import { api, call, Conflict, type Edit } from "./client.ts";

type Status = "Saved" | "Saving…" | "Save failed" | "Conflict";
export function useDraft(id: string, backup = false) {
  const preserve = useRef(backup);
  const [status, setStatus] = useState<Status>("Saved");
  const [error, setError] = useState("");
  const version = useRef(0);
  const current = useRef<Edit | null>(null);
  const pending = useRef(Promise.resolve());
  const dirty = useRef(false);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function save(edit: Edit) {
    current.current = edit;
    dirty.current = true;
    setStatus("Saving…");
    setError("");
    pending.current = pending.current.then(async () => {
      if (current.current !== edit) return;
      try {
        const result = await call("draft", id, {
          edit,
          version: version.current,
          reuse: preserve.current,
        });
        preserve.current = false;
        version.current = result.version;
        if (current.current === edit) {
          dirty.current = false;
          setStatus("Saved");
        }
      } catch (err) {
        if (current.current !== edit) return;
        setStatus(err instanceof Conflict ? "Conflict" : "Save failed");
        setError(
          err instanceof Conflict
            ? "Another tab saved a newer draft. Keep both to store this edit as a checkpoint and open the latest draft."
            : err instanceof TypeError
              ? "Save interrupted. Keep this tab open and retry."
              : (err as Error).message,
        );
      }
    });
  }

  async function retry(edit: Edit) {
    try {
      // A restarted server needs a fresh local session before accepting the draft.
      const response = await fetch(api + "workspace");
      if (!response.ok) throw Error();
      if (current.current === edit && dirty.current) save(edit);
    } catch {
      setError(
        "The local server is unavailable. Keep this tab open and retry after reconnecting.",
      );
    }
  }
  async function flush() {
    let last;
    do {
      last = pending.current;
      await last;
    } while (last !== pending.current);
    return !dirty.current;
  }
  return { status, error, save, version, flush, retry };
}
