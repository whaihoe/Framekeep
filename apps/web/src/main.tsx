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
createRoot(document.getElementById("root")!).render(
  <main>
    <h1>Framekeep</h1>
    <section>
      <ReactFlow
        defaultNodes={nodes}
        defaultEdges={edges}
        fitView
        fitViewOptions={{ padding: compact ? 0.12 : 0.2, maxZoom: 1.2 }}
        nodesConnectable={false}
        deleteKeyCode={null}
      >
        <Background color="#dedfdd" gap={24} />
        <Controls
          position="bottom-center"
          orientation="horizontal"
          showInteractive={false}
        />
      </ReactFlow>
    </section>
  </main>,
);
