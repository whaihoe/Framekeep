import React, { useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlow, Background, Controls, Position } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./style.css";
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
const compact = window.matchMedia("(max-width: 600px)").matches;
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
      </>
    ),
  },
  style: {
    width: compact ? (parents.length ? 270 : 170) : 290,
    padding: 6,
    borderRadius: 14,
  },
}));
const edges = revisions.flatMap(({ id, parents }) =>
  parents.map((source) => ({
    id: source + "-" + id,
    source,
    target: id,
    style: { stroke: "#a7aaa8", strokeWidth: 2 },
  })),
);
type Item = { id: string; title: string; position: { x: number; y: number } };
const api = "/api/images/";
const fit = { padding: compact ? 20 : 48, maxZoom: 1.2 };

function Workspace() {
  const [items, setItems] = React.useState<Item[]>([]);
  const [busy, setBusy] = React.useState(import.meta.env.DEV);
  const [error, setError] = React.useState("");
  const input = useRef<HTMLInputElement>(null);
  const saves = useRef(Promise.resolve());
  async function refresh() {
    try {
      await saves.current;
      const response = await fetch(api);
      if (!response.ok) throw Error();
      setItems(await response.json());
    } catch {
      setError(
        "Could not read your project. Check the local server and reload.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (import.meta.env.DEV) void refresh();
  }, []);
  async function upload(files: File[]) {
    if (!files.length) return;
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
            headers: { "Content-Type": "image/png" },
            body: file,
          },
        );
        if (!result.ok)
          failed.push(
            file.name +
              (result.status === 400
                ? " needs a valid, still PNG up to 16 MP."
                : " could not be saved. Check the server."),
          );
      } catch {
        failed.push(file.name + " could not reach the local server.");
      }
    }
    setError(failed.join(" "));
    await refresh();
  }
  const images = items.map(({ id, title, position }) => ({
    id,
    position,
    ariaLabel: title,
    data: {
      label: (
        <>
          <img src={api + id} alt="" draggable={false} />
          <strong>{title}</strong>
        </>
      ),
    },
    style: { ...nodes[0].style, width: compact ? 180 : 290 },
  }));
  return (
    <main>
      <header>
        <h1>Framekeep</h1>
        {import.meta.env.DEV && (
          <>
            <input
              hidden
              ref={input}
              type="file"
              accept="image/png"
              multiple
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                void upload(files);
              }}
            />
            <button disabled={busy} onClick={() => input.current?.click()}>
              {busy ? "Loading…" : "Import PNG"}
            </button>
          </>
        )}
        {error && <div role="alert">{error}</div>}
      </header>
      <section>
        <ReactFlow<import("@xyflow/react").Node>
          key={items.length}
          defaultNodes={items.length ? images : nodes}
          defaultEdges={items.length ? [] : edges}
          fitView
          fitViewOptions={fit}
          minZoom={0.05}
          nodesConnectable={false}
          deleteKeyCode={null}
          onNodesChange={(changes) => {
            if (!items.length) return;
            for (const change of changes) {
              if (
                change.type !== "position" ||
                change.dragging ||
                !change.position
              )
                continue;
              const { id, position } = change;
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
          <Background color="#dedfdd" gap={24} />
          <Controls
            position="bottom-center"
            orientation="horizontal"
            showInteractive={false}
            fitViewOptions={fit}
          />
        </ReactFlow>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Workspace />);
