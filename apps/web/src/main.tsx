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
const nodes = revisions.map(({ id, title, parents }, index) => ({
  id,
  position: parents.length ? { x: 410, y: 125 } : { x: 0, y: index * 250 },
  sourcePosition: Position.Right,
  targetPosition: Position.Left,
  type: parents.length ? "output" : "input",
  data: {
    label: (
      <>
        <Artwork id={id} />
        <strong>{title}</strong>
        <small>
          {parents.length ? "MERGE" : "SOURCE"} / 0{index + 1}
        </small>
      </>
    ),
  },
  style: {
    width: 290,
    padding: 8,
    borderRadius: 15,
    border: "1px solid #dadbd4",
    boxShadow: "0 5px 15px #2523140c",
  },
}));
const edges = revisions.flatMap(({ id, parents }) =>
  parents.map((source) => ({
    id: source + "-" + id,
    source,
    target: id,
    style: { stroke: "#747969", strokeWidth: 2 },
  })),
);
createRoot(document.getElementById("root")!).render(
  <main>
    <header>
      <b>Framekeep</b>
      <span>01 &nbsp; / &nbsp; Landscape study</span>
      <em>Local demo</em>
    </header>
    <section>
      <ReactFlow
        defaultNodes={nodes}
        defaultEdges={edges}
        fitView
        fitViewOptions={{ padding: 0.16, maxZoom: 1.2 }}
        nodesConnectable={false}
        deleteKeyCode={null}
      >
        <Background color="#cbcfc3" gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </section>
    <footer>Drag to arrange · Scroll to zoom</footer>
  </main>,
);
