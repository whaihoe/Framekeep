import React, { useState } from "react";
import type { Brief } from "./References.tsx";
import { call } from "./client.ts";

type Preview = { slot: number; description: string; preview: string | null };
export function Review({ brief }: { brief: Brief }) {
  const [items, set] = useState<Preview[]>(),
    [error, report] = useState("");
  return (
    <details
      className="briefReview"
      onToggle={(e) => {
        if (e.currentTarget.open && !items)
          call("review-guides", "", brief)
            .then(set)
            .catch((err) => report(err.message));
      }}
    >
      <summary>Preview guides for Codex</summary>
      {error ? (
        <p role="alert">{error}</p>
      ) : items ? (
        items.map((item) => (
          <div key={item.slot}>
            {item.preview ? (
              <img
                alt={"Outgoing guide @" + item.slot}
                src={"data:image/png;base64," + item.preview}
              />
            ) : (
              <b>Local only</b>
            )}
            <p>{item.description}</p>
          </div>
        ))
      ) : (
        <p>Preparing previews…</p>
      )}
    </details>
  );
}
