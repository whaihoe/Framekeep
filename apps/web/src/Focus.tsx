import React, { useRef, useState } from "react";
import { api } from "./client.ts";
export type Crop = { left: number; top: number; right: number; bottom: number };
export function Focus({
  id,
  slot,
  crop,
  apply,
}: {
  id: string;
  slot: number;
  crop?: Crop;
  apply: (value?: Crop) => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [draft, draw] = useState<Crop>();
  const box = draft ?? crop;
  function position(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.max(0, Math.min(1, n));
    return {
      x: clamp((e.clientX - rect.left) / rect.width),
      y: clamp((e.clientY - rect.top) / rect.height),
    };
  }
  function rectangle(e: React.PointerEvent<HTMLDivElement>) {
    const a = start.current!,
      b = position(e);
    return {
      left: Math.min(a.x, b.x),
      right: Math.max(a.x, b.x),
      top: Math.min(a.y, b.y),
      bottom: Math.max(a.y, b.y),
    };
  }
  return (
    <details className="focusRef">
      <summary>
        {crop ? "Cropped guide" : "Focus on a detail"} · @{slot}
      </summary>
      <p>
        Drag a box around the detail to share. Everything outside stays out of
        this guide.
      </p>
      <div
        className="cropStage"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = position(e);
        }}
        onPointerMove={(e) => {
          if (start.current && e.isPrimary) draw(rectangle(e));
        }}
        onPointerUp={(e) => {
          if (!start.current || !e.isPrimary) return;
          const c = rectangle(e);
          start.current = null;
          draw(undefined);
          if (c.right - c.left >= 0.02 && c.bottom - c.top >= 0.02) apply(c);
        }}
        onPointerCancel={() => {
          draw(undefined);
          start.current = null;
        }}
      >
        <img src={api + id} alt={"Guide @" + slot} draggable={false} />
        {box && (
          <i
            style={{
              left: box.left * 100 + "%",
              top: box.top * 100 + "%",
              width: (box.right - box.left) * 100 + "%",
              height: (box.bottom - box.top) * 100 + "%",
            }}
          />
        )}
      </div>
      <div className="refHead">
        <button
          onClick={() =>
            apply({ left: 0.25, right: 0.75, top: 0.25, bottom: 0.75 })
          }
        >
          Centre half
        </button>
        <button disabled={!crop} onClick={() => apply()}>
          Full image
        </button>
      </div>
    </details>
  );
}
