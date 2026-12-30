import React, { useState, useEffect } from "react";
import { call } from "./client.ts";

export function Direction({ id }: { id: string }) {
  const [state, setState] = useState("undecided"),
    [note, setNote] = useState(""),
    [active, setActive] = useState(false),
    [message, report] = useState(""),
    [ready, setReady] = useState(false);
  useEffect(() => {
    let ignore = false;
    call("direction", id)
      .then((data) => {
        if (ignore) return;
        const item = data.decisions.find((d: { id: string }) => d.id === id);
        setState(item?.state ?? "undecided");
        setNote(item?.note ?? "");
        setActive(data.active === id);
        setReady(true);
      })
      .catch(() => report("Could not load decisions."));
    return () => {
      ignore = true;
    };
  }, [id]);
  return (
    <details onChange={() => report("")}>
      <summary>
        Direction {active ? "· Current" : ""}{" "}
        {state !== "undecided" ? "· " + state : ""}
      </summary>
      <label>
        Decision
        <select
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            if (e.target.value === "rejected") setActive(false);
          }}
        >
          {["undecided", "approved", "reusable", "rejected"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <label className="row">
        <input
          style={{ width: "auto" }}
          type="checkbox"
          checked={active}
          disabled={state === "rejected"}
          onChange={(e) => setActive(e.target.checked)}
        />
        Continue from here
      </label>
      <textarea
        aria-label="Direction notes"
        placeholder="Keep the room. Reuse this screen."
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
      />
      <button
        disabled={!ready}
        onClick={() =>
          call("decision", id, { state, note, active })
            .then(() => report("Saved for this project."))
            .catch((e) => report(e.message))
        }
      >
        Save direction
      </button>
      <small role="status">{message}</small>
    </details>
  );
}

export function Requests() {
  const [rows, setRows] = useState<
    { request: string; status: string; prompt: string }[]
  >([]);
  const [error, report] = useState("");
  const load = () =>
    call("direction", "")
      .then((data) => setRows(data.requests))
      .catch((e) => report(e.message));
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>Open Codex requests</summary>
      <p>
        Closing a request prevents publication here. Generation may still run in
        Codex.
      </p>
      {rows.length === 0 && <p>No open requests.</p>}
      {rows.map((row) => (
        <div key={row.request}>
          <small>
            {row.status} · {row.request}
          </small>
          <p>{row.prompt.slice(0, 120)}</p>
          <button
            type="button"
            onClick={() =>
              call("cancel-request", "", row)
                .then(load)
                .catch((e) => report(e.message))
            }
          >
            Close request
          </button>
        </div>
      ))}
      <small role="alert">{error}</small>
    </details>
  );
}
