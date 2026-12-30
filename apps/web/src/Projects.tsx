import { Requests } from "./Direction.tsx";
import React, { useEffect, useRef, useState } from "react";
import { call, workspace } from "./client.ts";
export function Projects() {
  const [list, setList] = useState<{ id: string; name: string }[]>([]);
  const [error, report] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const load = () =>
    call("projects", "")
      .then(setList)
      .catch(() => report("Could not load projects."));
  useEffect(() => {
    void load();
  }, []);
  function open(id: string) {
    location.assign(id === "default" ? "/" : "/?project=" + id);
  }
  return (
    <>
      <button
        className="projectName"
        aria-label="Switch project"
        onClick={() => {
          void load();
          dialog.current!.showModal();
        }}
      >
        {list.find((p) => p.id === workspace)?.name ?? "Projects"}{" "}
        <span aria-hidden>⌄</span>
      </button>
      <dialog className="generate projects" aria-label="Projects" ref={dialog}>
        <h2>Projects</h2>
        <p>
          Each project keeps its own canvas, versions and requests on this
          device.
        </p>
        <div className="projectList">
          {list.map((p) => (
            <button
              key={p.id}
              aria-current={workspace === p.id}
              onClick={() =>
                workspace === p.id ? dialog.current!.close() : open(p.id)
              }
            >
              {p.name}
              {workspace === p.id ? " ✓" : ""}
            </button>
          ))}
        </div>
        <Requests />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              open((await call("new-project", "", { name })).id);
            } catch (err) {
              report((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <input
            placeholder="Project name"
            aria-label="Project name"
            maxLength={60}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <button type="button" onClick={() => dialog.current!.close()}>
              Cancel
            </button>
            <button disabled={busy || !name.trim()} className="primary">
              Create project
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
