import { BriefProvider, BriefSettings } from "./ProjectBrief.tsx";
import { useLocal, LocalContext, LocalStatus } from "./Local.tsx";
import { Composer, useComposer, pending } from "./Composer.tsx";
import { type Brief } from "./References.tsx";
import { Projects } from "./Projects.tsx";
import { Dock, useHand } from "./Dock.tsx";
import { Icon } from "./Icon.tsx";
import { rememberView, savedView } from "./viewport.ts";
import { Generate } from "./Generate.tsx";
import { Editor } from "./Editor.tsx";
import { api, call, type Item } from "./client.ts";
import React, { useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlow, Background, SelectionMode, Position } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./style.css";
import "./canvas.css";
import { frames, revisions } from "../../../packages/workspace/src/example.ts";

function Artwork({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = frames[id as keyof typeof frames];
  useEffect(() => {
    ref
      .current!.getContext("2d")!
      .putImageData(
        new ImageData(
          new Uint8ClampedArray(frame.rgba),
          frame.width,
          frame.height,
        ),
        0,
        0,
      );
  }, [frame]);
  return <canvas ref={ref} width={frame.width} height={frame.height} />;
}
const media = window.matchMedia("(max-width: 600px)");
function demo(compact: boolean) {
  const nodes = revisions.map(({ id, title, parents }, index) => ({
    id,
    position: compact
      ? parents.length
        ? { x: 48, y: 215 }
        : { x: index * 195, y: 0 }
      : parents.length
        ? { x: 410, y: 125 }
        : { x: 0, y: index * 250 },
    sourcePosition: compact ? Position.Bottom : Position.Right,
    targetPosition: compact ? Position.Top : Position.Left,
    type: parents.length ? "output" : "input",
    data: {
      label: (
        <>
          <Artwork id={id} />
          <strong>{title}</strong>
          <small>
            {parents.length ? "Combined image" : "Source " + (index + 1)}
          </small>
        </>
      ),
    },
    style: {
      width: compact ? (parents.length ? 270 : 170) : 290,
      padding: 6,
      borderRadius: 18,
    },
  }));
  return nodes;
}
const edges = revisions.flatMap(({ id, parents }) =>
  parents.map((source) => ({
    id: source + "-" + id,
    source,
    target: id,
    style: { stroke: "#789e91", strokeWidth: 2 },
  })),
);

function Workspace() {
  const composer = useComposer();
  const [compact, setCompact] = React.useState(media.matches);
  useEffect(() => {
    const resize = () => setCompact(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const nodes = React.useMemo(() => demo(compact), [compact]);
  const fit = { padding: compact ? 20 : 78, maxZoom: 1.2 };
  const [items, setItems] = React.useState<Item[]>([]);
  const [busy, setBusy] = React.useState(import.meta.env.DEV);
  const [unavailable, setUnavailable] = React.useState(false);
  const [error, setError] = React.useState(
    location.hash === "#signin-failed"
      ? "ChatGPT sign-in failed or plan access was declined."
      : location.hash === "#connected"
        ? "ChatGPT plan connected. Return to your original Framekeep tab."
        : "",
  );
  const input = useRef<HTMLInputElement>(null);
  const saves = useRef(Promise.resolve());
  const revision = useRef(0);
  const last = useRef("");
  const polling = useRef(false);
  const [arrival, notify] = React.useState<Item>();
  useEffect(() => {
    if (!arrival) return;
    const timer = setTimeout(() => notify(undefined), 7000);
    return () => clearTimeout(timer);
  }, [arrival]);

  const [reload, setReload] = React.useState(0);
  const [pair, setPair] = React.useState<{ source: string; target: string }>();
  function combine(source: string, target: string) {
    if (source === target || archive || !items.length) return;
    setPair({ source, target });
    select(source);
  }
  const [selected, select] = React.useState("");
  const [brief, setBrief] = React.useState<Brief>({
    prompt: "",
    references: [],
  });
  const [generate, setGenerate] = React.useState(false);
  const [gallery, setGallery] = React.useState(false);
  const [archive, setArchive] = React.useState(false);
  const active = items.find((i) => i.id === selected && !i.archived);
  const { hand, setHand } = useHand(!gallery && !generate && !active);
  const engine = useLocal(
    import.meta.env.DEV && !busy && !unavailable,
    () => void refresh(undefined, true),
  );
  async function refresh(next?: string, background = false, poll = false) {
    if (background && polling.current) return;
    if (background) polling.current = true;
    const current = ++revision.current;
    try {
      await saves.current;
      const response = await fetch(
        api +
          "workspace" +
          (poll ? "?after=" + encodeURIComponent(last.current) : ""),
      );
      if (current !== revision.current) return;
      if (response.status === 204) {
        setUnavailable(false);
        return;
      }
      if (!response.ok) throw Error();
      const list: Item[] = await response.json();
      if (current !== revision.current) return;
      setUnavailable(false);
      const latest = list.at(-1);
      if (
        background &&
        latest &&
        !latest.archived &&
        latest.id !== last.current
      )
        notify(latest);
      last.current = latest?.id ?? "";
      setItems((prev) =>
        JSON.stringify(prev) === JSON.stringify(list) ? prev : list,
      );
      if (next) {
        setPair(undefined);
        select(next);
      }
    } catch {
      if (current === revision.current) setUnavailable(true);
    } finally {
      if (background) polling.current = false;
      else setBusy(false);
    }
  }
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const reload = (event?: Event) => {
      if (
        !document.hidden &&
        !document.querySelector("dialog[open], .react-flow__node.dragging") &&
        !busy
      )
        void refresh(undefined, true, !event);
    };
    window.addEventListener("focus", reload);
    const timer = setInterval(reload, 3000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", reload);
    };
  }, [busy]);
  useEffect(() => {
    if (import.meta.env.DEV) void refresh();
  }, []);
  async function upload(files: File[]) {
    if (!files.length) return;
    setArchive(false);
    setBusy(true);
    setError("");
    const failed: string[] = [];
    for (const file of files) {
      try {
        if (file.size > 12 * 1024 * 1024) {
          failed.push(file.name + " exceeds 12 MiB.");
          continue;
        }
        const result = await fetch(
          api + "?" + new URLSearchParams({ name: file.name }),
          {
            method: "POST",
            headers: { "Content-Type": file.type || "image/png" },
            body: file,
          },
        );
        if (!result.ok)
          failed.push(
            file.name +
              (result.status === 400
                ? " needs a still PNG, JPEG or WebP up to 16 MP."
                : " could not be saved. Check the server."),
          );
      } catch {
        failed.push(file.name + " could not reach the local server.");
      }
    }
    setError(failed.join(" "));
    await refresh();
  }

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (
        !busy &&
        !generate &&
        !active &&
        import.meta.env.DEV &&
        e.clipboardData?.files.length
      )
        void upload(Array.from(e.clipboardData.files));
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [busy, active, generate]);
  const shown = items.filter(
    (i) => i.archived === archive && (archive || !i.successor || !!i.waiting),
  );
  const board = shown.map((item) => item.id).join(",");
  const viewport = board ? savedView(archive, board) : undefined;
  const byId = new Map(items.map((i) => [i.id, i]));
  function visibleParent(id: string): string {
    while (!archive && byId.get(id)?.successor) id = byId.get(id)!.successor!;
    return id;
  }
  const links = shown.flatMap((i) =>
    [...new Set([...i.parents.map(visibleParent), ...(i.references ?? [])])]
      .filter((p) => p !== i.id && shown.some((n) => n.id === p))
      .map((p) => ({
        id: p + "-" + i.id,
        source: p,
        target: i.id,
        label: i.referenceSlots?.[p] ? "@" + i.referenceSlots[p] : undefined,
        style: i.references?.includes(p)
          ? { stroke: "#6481b4", strokeWidth: 2, strokeDasharray: "6 5" }
          : { stroke: "#809588", strokeWidth: 2 },
      })),
  );
  const images = shown.map(({ id, title, position, waiting, parents }) => ({
    id,
    position,
    ariaLabel: title,
    data: {
      label: (
        <>
          <img src={api + id} alt="" draggable={false} />
          <button
            className="nodrag nopan card-edit"
            onClick={() => {
              if (archive) {
                void call("archive", id, { archived: false })
                  .then(() => {
                    setArchive(false);
                    return refresh();
                  })
                  .catch(() => setError("Could not restore image."));
              } else select(id);
            }}
          >
            {!archive && !waiting && <Icon name="edit" />}
            {archive
              ? "Restore"
              : waiting
                ? "Review AI (" + waiting + ")"
                : parents.length === 2 &&
                    parents.some(
                      (p) => visibleParent(p) !== p && visibleParent(p) !== id,
                    )
                  ? "Source updated"
                  : "Edit"}
          </button>
          <strong title={title}>{title}</strong>
        </>
      ),
    },
    style: { ...nodes[0].style, width: compact ? 180 : 290 },
  }));
  const workspaceView = (
    <main
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!busy && !generate && !active && import.meta.env.DEV)
          void upload(Array.from(e.dataTransfer.files));
      }}
    >
      {generate && (
        <Generate
          items={items}
          initial={brief}
          refresh={() => refresh()}
          done={(child) => {
            setGenerate(false);
            if (child) {
              setArchive(false);
              void refresh(child);
            }
          }}
        />
      )}{" "}
      {active && (
        <Editor
          remix={(b) => {
            setPair(undefined);
            select("");
            setBrief(b);
            setGenerate(true);
          }}
          partner={pair?.source === active.id ? pair.target : undefined}
          key={active.id + reload}
          reload={() => setReload((v) => v + 1)}
          item={active}
          items={items}
          close={() => {
            setPair(undefined);
            select("");
            void refresh();
          }}
          refresh={refresh}
        />
      )}
      <header>
        <h1>
          <i>
            <Icon name="mark" />
          </i>
          Framekeep
        </h1>
        <div className="switch">
          <button aria-pressed={!gallery} onClick={() => setGallery(false)}>
            <Icon name="tree" />
            Canvas
          </button>
          <button aria-pressed={gallery} onClick={() => setGallery(true)}>
            <Icon name="grid" />
            Gallery
          </button>
        </div>
        {import.meta.env.DEV && (
          <>
            <input
              hidden
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                void upload(files);
              }}
            />
            <nav>
              <button
                className="create"
                disabled={busy}
                onClick={() => {
                  setBrief({ prompt: "", references: [] });
                  setGenerate(true);
                }}
              >
                <Icon name="spark" />
                Generate
              </button>
              {(archive || items.some((i) => i.archived)) && (
                <button className="minor" onClick={() => setArchive(!archive)}>
                  {archive ? "Back to project" : "Archive"}
                </button>
              )}
              <button
                className="minor upload"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <Icon name="upload" />
                {busy ? "Loading…" : "Import images"}
              </button>
            </nav>
          </>
        )}
        {unavailable && (
          <div role="alert">
            Folder unavailable.{" "}
            <button onClick={() => void refresh()}>Retry</button>
          </div>
        )}
        {error && <div role="alert">{error}</div>}
      </header>
      <section>
        {engine.job && (!shown.length || gallery || archive) && (
          <div className="localFloat">
            <LocalStatus />
          </div>
        )}
        {!generate && !engine.job && !shown.length && engine.note && (
          <div role="status" className="localFloat localStatus">
            {engine.note}
          </div>
        )}
        {arrival && (
          <div className="arrival" role="status">
            <img src={api + arrival.id} alt="" />
            <span>{arrival.title}</span>
            <button
              onClick={() => {
                setArchive(false);
                select(arrival.id);
                notify(undefined);
              }}
            >
              Open
            </button>
          </div>
        )}
        <div className="context">
          {import.meta.env.DEV && !busy ? <Projects /> : <b>Framekeep</b>}
          <span>
            {items.length
              ? archive
                ? "Archive"
                : shown.length === 1
                  ? "1 image"
                  : shown.length + " images"
              : !import.meta.env.DEV
                ? "Example"
                : "Empty canvas"}
          </span>
          {import.meta.env.DEV && !busy && !unavailable && (
            <BriefSettings />
          )}{" "}
        </div>
        {import.meta.env.DEV && !shown.length && (unavailable || busy) ? (
          <div className="empty">
            <h2>{busy ? "Loading…" : "Could not open this folder"}</h2>
          </div>
        ) : !shown.length && import.meta.env.DEV ? (
          <div className="empty">
            <h2>{archive ? "Archive is empty" : "Start a new canvas"}</h2>
            {!archive && (
              <p>
                Drop PNG, JPEG or WebP images here or generate your first image.
              </p>
            )}
          </div>
        ) : gallery ? (
          <div className="gallery">
            {(items.length ? images : nodes).map((node) => (
              <article key={node.id}>{node.data.label}</article>
            ))}
          </div>
        ) : (
          <ReactFlow<import("@xyflow/react").Node>
            key={JSON.stringify([
              archive,
              compact,
              shown.map((i) => [i.id, i.title, i.waiting]),
            ])}
            onNodeDoubleClick={(_, node) => {
              if (items.length && !archive && node.id !== pending)
                select(node.id);
            }}
            className={hand ? "panning" : "selecting"}
            panOnScroll
            panOnScrollSpeed={1}
            zoomOnScroll={false}
            zoomOnPinch
            zoomActivationKeyCode={["Meta", "Control"]}
            zoomOnDoubleClick={false}
            panOnDrag={hand ? true : [1]}
            panActivationKeyCode={null}
            selectionKeyCode={null}
            selectionMode={SelectionMode.Partial}
            selectionOnDrag={!hand}
            multiSelectionKeyCode={["Shift", "Meta", "Control"]}
            nodesDraggable={!hand}
            elementsSelectable={!hand}
            defaultNodes={items.length ? images : nodes}
            edges={
              items.length
                ? [
                    ...links,
                    ...(archive
                      ? []
                      : composer.draft.references.map((r) => ({
                          id: "draft-" + r.id,
                          source: r.id,
                          target: pending,
                          label: "@" + r.slot,
                          style: { stroke: "#167551", strokeWidth: 2.8 },
                          labelStyle: {
                            fill: "#155339",
                            fontWeight: 650,
                            fontSize: 16,
                          },
                        }))),
                  ]
                : edges
            }
            fitView={!viewport}
            defaultViewport={viewport}
            onMoveEnd={(_, view) => {
              if (board) rememberView(archive, board, view);
            }}
            fitViewOptions={fit}
            minZoom={0.05}
            nodesConnectable={!!items.length && !archive && !hand}
            onConnect={({ source, target }) =>
              composer.attach([source, target])
            }
            onNodeClick={(e, n) => {
              if (
                !archive &&
                (composer.pick.current ||
                  e.shiftKey ||
                  composer.draft.references.length) &&
                n.id !== pending &&
                !hand &&
                !(e.target as Element).closest("button,.react-flow__handle")
              ) {
                if (engine.job || engine.busy) return;
                if (composer.pick.current) composer.pick.current(n.id);
                else composer.attach([n.id]);
              }
            }}
            isValidConnection={(edge) =>
              !engine.job &&
              !engine.busy &&
              !composer.busy &&
              !composer.draft.request &&
              edge.source !== edge.target
            }
            connectionRadius={36}
            connectionLineStyle={{ stroke: "#13855f", strokeWidth: 3 }}
            deleteKeyCode={null}
            onNodesChange={(changes) => {
              if (!items.length) return;
              for (const change of changes) {
                if (
                  change.type !== "position" ||
                  change.id === pending ||
                  change.dragging ||
                  !change.position
                )
                  continue;
                const { id, position } = change;
                setItems((prev) =>
                  prev.map((item) =>
                    item.id === id ? { ...item, position } : item,
                  ),
                );
                saves.current = saves.current
                  .then(async () => {
                    const response = await fetch(api + id, {
                      method: "PATCH",
                      keepalive: true,
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(position),
                    });
                    if (!response.ok) throw Error();
                  })
                  .catch(() =>
                    setError(
                      "Position not saved. Check the server and move the image again.",
                    ),
                  );
              }
            }}
          >
            <Background color="#c9ceca" gap={21} size={1.25} />
            {items.length > 0 && !archive && (
              <Composer state={composer} items={shown} combine={combine} />
            )}
            <Dock
              guide={
                items.length && !archive && !engine.job && !engine.busy
                  ? composer.attach
                  : undefined
              }
              hand={hand}
              setHand={setHand}
              padding={fit.padding}
            />
          </ReactFlow>
        )}
      </section>
    </main>
  );
  return (
    <LocalContext.Provider value={engine}>
      <BriefProvider ready={import.meta.env.DEV && !busy && !unavailable}>
        {workspaceView}
      </BriefProvider>
    </LocalContext.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<Workspace />);
