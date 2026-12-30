import React, { useState, useRef, useEffect } from "react";
import { call, workspace, rootApi } from "./client.ts";
type Folder = {
  id: string;
  name: string;
  count?: number;
  cover?: string;
  unavailable?: boolean;
};
export function Projects() {
  const [list, setList] = useState<Folder[]>([]),
    [error, report] = useState(""),
    [name, setName] = useState(""),
    [rename, setRename] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const load = (full = false) =>
    call(full ? "folders" : "projects", "")
      .then(setList)
      .catch(() => report("Could not load folders."));
  useEffect(() => {
    void load();
  }, []);
  const current = list.find((p) => p.id === workspace);
  const open = (id: string) =>
    location.assign(id === "default" ? "/" : "/?project=" + id);
  return (
    <>
      <button
        className="projectName"
        aria-label="Browse folders"
        onClick={() => {
          setRename("");
          setName("");
          report("");
          setSearch("");
          void load(true);
          dialog.current!.showModal();
        }}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden
        >
          <path d="M3 6Q3 4 5 4H10L13 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18Z" />
        </svg>
        {current?.name ?? "Folders"} ⌄
      </button>
      <dialog ref={dialog} className="generate projects" aria-label="Folders">
        <div className="folderHead">
          <h2>Folders</h2>
          <button
            aria-label="Close folders"
            onClick={() => dialog.current!.close()}
          >
            ×
          </button>
        </div>
        <p>Each folder has its own canvas and gallery.</p>
        {list.length > 4 && (
          <input
            type="search"
            placeholder="Search folders"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        <div className="projectList">
          {list
            .filter((p) =>
              p.name.toLowerCase().includes(search.trim().toLowerCase()),
            )
            .map((p) => (
              <div key={p.id} className="folderRow">
                <button
                  aria-label={p.name}
                  aria-current={p.id === workspace}
                  disabled={p.unavailable}
                  onClick={() =>
                    p.id === workspace ? dialog.current!.close() : open(p.id)
                  }
                >
                  {p.cover ? (
                    <img
                      alt=""
                      src={
                        rootApi +
                        (p.id === "default" ? "" : "p/" + p.id + "/") +
                        p.cover
                      }
                    />
                  ) : (
                    <i aria-hidden />
                  )}
                  <div>
                    <b>{p.name}</b>
                    <small>
                      {p.unavailable
                        ? "Unavailable"
                        : p.count === undefined
                          ? "Loading…"
                          : p.count + " image" + (p.count === 1 ? "" : "s")}
                      {p.id === workspace ? " · Current" : ""}
                    </small>
                  </div>
                </button>
                <button
                  aria-label={"Rename " + p.name}
                  onClick={() => {
                    setRename(p.id);
                    setName(p.name);
                    report("");
                  }}
                >
                  Rename
                </button>
              </div>
            ))}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              if (rename) {
                await call("rename-folder", rename, { name });
                setRename("");
                setName("");
                setSearch("");
                report("");
                await load(true);
              } else open((await call("new-project", "", { name })).id);
            } catch (err) {
              report((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            aria-label="Folder name"
            placeholder="New folder name"
            maxLength={60}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button disabled={busy || !name.trim()} className="primary">
            {rename ? "Save name" : "New folder"}
          </button>
          {rename && (
            <button
              type="button"
              onClick={() => {
                setRename("");
                setName("");
              }}
            >
              Cancel
            </button>
          )}
        </form>
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}

export function Organize({ id, title }: { id: string; title: string }) {
  const [folders, setFolders] = useState<Folder[]>([]),
    [to, setTo] = useState(""),
    [message, report] = useState("");
  const current = folders.find((p) => p.id === workspace);
  const reference = JSON.stringify({
    folder: current?.name,
    title,
    workspace,
    id,
  });
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open)
          void call("projects", "")
            .then(setFolders)
            .catch((e) => report(e.message));
      }}
    >
      <summary>Organise image</summary>
      <button
        disabled={!current}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText("Framekeep image " + reference);
            report("Image reference copied.");
          } catch {
            report(reference);
          }
        }}
      >
        Copy image reference
      </button>
      <select
        aria-label="Destination folder"
        value={to}
        onChange={(e) => {
          setTo(e.target.value);
          report("");
        }}
      >
        <option value="">Choose a folder</option>
        {folders
          .filter((p) => p.id !== workspace)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </select>
      <p>Copy the saved image. Versions and drafts stay here.</p>
      <button
        disabled={!to}
        onClick={() =>
          call("copy-image", id, { from: workspace, to })
            .then(() =>
              report(
                "Image available in " +
                  folders.find((p) => p.id === to)?.name +
                  ".",
              ),
            )
            .catch((e) => report(e.message))
        }
      >
        Copy to folder
      </button>
      <small role="status" style={{ overflowWrap: "anywhere" }}>
        {message}
      </small>
    </details>
  );
}
