import { Review } from "./Review.tsx";
import { Focus, type Crop } from "./Focus.tsx";
import React, { useEffect, useState, useRef } from "react";
import { api, call, type Item } from "./client.ts";
import "./references.css";

export type Guide = {
  crop?: Crop;
  id: string;
  slot: number;
  role: string;
  note: string;
};
export type Brief = { prompt: string; references: Guide[] };
const roles = [
  "Guide",
  "Subject",
  "Setting",
  "Lighting",
  "Style",
  "Composition",
  "Screen",
];
export function initialGuides(ids: string[]): Guide[] {
  return ids.map((id, i) => ({ id, slot: i + 1, role: roles[i], note: "" }));
}
export function References({
  items,
  brief,
  update,
  refresh,
}: {
  items: Item[];
  brief: Brief;
  update: (brief: Brief) => void;
  refresh: () => Promise<void>;
}) {
  const { references: refs, prompt } = brief;
  const [pick, setPick] = useState(0),
    [search, filter] = useState(""),
    [name, setName] = useState(""),
    [error, report] = useState(""),
    [busy, setBusy] = useState(false);
  const [sets, setSets] = useState<(Brief & { name: string })[]>([]);
  const upload = useRef<HTMLInputElement>(null);
  const current = items.filter((i) => !i.archived && !i.successor);
  const available = current.filter(
    (i) =>
      !refs.some((r) => r.id === i.id) &&
      i.title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  useEffect(() => {
    call("reference-sets", "")
      .then(setSets)
      .catch((e) => report(e.message));
  }, []);
  function change(references: Guide[]) {
    update({ prompt, references });
    report("");
  }
  function patch(slot: number, data: Partial<Guide>) {
    change(refs.map((r) => (r.slot === slot ? { ...r, ...data } : r)));
  }
  function choose(id: string) {
    if (refs.some((r) => r.id === id)) {
      report("This image is already in the brief.");
      return;
    }
    if (pick > 0) patch(pick, { id, crop: undefined });
    else {
      const slot = [1, 2, 3, 4, 5].find((s) => !refs.some((r) => r.slot === s));
      if (!slot) return;
      change([...refs, { id, slot, role: roles[slot], note: "" }]);
    }
    setPick(0);
    filter("");
  }
  async function importRef(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 12 * 1024 * 1024)
        throw Error("Choose an image under 12 MiB.");
      const res = await fetch(
        api + "?" + new URLSearchParams({ reuse: "1", name: file.name }),
        { method: "POST", headers: { "Content-Type": file.type }, body: file },
      );
      if (!res.ok) throw Error("Choose a still PNG, JPEG or WebP up to 16 MP.");
      const id = await res.text();
      await refresh();
      choose(id);
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="refTray"
      aria-label="References"
      onPaste={(e) => {
        const image = e.clipboardData.files[0];
        if (image && pick && !busy) {
          e.preventDefault();
          e.stopPropagation();
          void importRef(image);
        }
      }}
    >
      <div className="refHead">
        <strong>
          References <small>{refs.length} / 5</small>
        </strong>
        {sets.length > 0 && (
          <select
            aria-label="Load reference set"
            value=""
            onChange={(e) => {
              const next = sets.find((s) => s.name === e.target.value);
              if (!next) return;
              if (
                (refs.length || prompt) &&
                !confirm("Replace the current brief with this saved set?")
              )
                return;
              update({ prompt: next.prompt, references: next.references });
              setPick(0);
              report("");
            }}
          >
            <option value="">Saved sets</option>
            {sets.map((s) => (
              <option key={s.name}>{s.name}</option>
            ))}
          </select>
        )}
        {refs.length < 5 && (
          <button disabled={busy} onClick={() => setPick(pick === -1 ? 0 : -1)}>
            {pick === -1 ? "Close" : "+ Add image"}
          </button>
        )}
      </div>
      {refs.map((r) => {
        const item = current.find((i) => i.id === r.id);
        return (
          <div key={r.slot}>
            <div className="refRow">
              <button
                className="refThumb"
                title="Replace image"
                aria-label={"Replace @" + r.slot}
                onClick={() => setPick(pick === r.slot ? 0 : r.slot)}
              >
                {item ? <img src={api + r.id} alt={item.title} /> : "Replace"}
                <b>@{r.slot}</b>
              </button>
              <div>
                <div className="refHead">
                  <select
                    value={r.role}
                    aria-label={"Role @" + r.slot}
                    onChange={(e) =>
                      patch(r.slot, {
                        role: e.target.value,
                        crop: e.target.value === "Screen" ? undefined : r.crop,
                      })
                    }
                  >
                    {roles.map((role) => (
                      <option key={role}>{role}</option>
                    ))}
                  </select>
                  <small title={item?.title}>
                    {item?.title ?? "Unavailable · replace"}
                  </small>
                  <button
                    aria-label={"Remove @" + r.slot}
                    onClick={() => {
                      change(refs.filter((i) => i.slot !== r.slot));
                      setPick(0);
                    }}
                  >
                    ×
                  </button>
                </div>
                <input
                  aria-label={"Direction @" + r.slot}
                  value={r.note}
                  maxLength={240}
                  onChange={(e) => patch(r.slot, { note: e.target.value })}
                  placeholder={
                    r.role === "Screen"
                      ? "Where should the screen go?"
                      : r.role === "Lighting"
                        ? "e.g. Only the long morning shadows"
                        : "What should carry over?"
                  }
                />
              </div>
            </div>
            {item && r.role !== "Screen" && (
              <Focus
                key={r.id}
                id={r.id}
                slot={r.slot}
                crop={r.crop}
                apply={(crop) => patch(r.slot, { crop })}
              />
            )}
          </div>
        );
      })}
      {pick !== 0 && (
        <div
          className="refPicker"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!busy) void importRef(e.dataTransfer.files[0]);
          }}
        >
          <div className="refHead">
            <input
              aria-label="Search images"
              value={search}
              placeholder="Search this folder"
              onChange={(e) => filter(e.target.value)}
            />
            <input
              ref={upload}
              hidden
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                void importRef(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button disabled={busy} onClick={() => upload.current?.click()}>
              {busy ? "Importing…" : "Import"}
            </button>
          </div>
          <div className="refGrid">
            {available.map((i) => (
              <button
                key={i.id}
                title={i.title}
                disabled={busy}
                onClick={() => choose(i.id)}
              >
                <img loading="lazy" src={api + i.id} alt="" />
                {i.title}
              </button>
            ))}
          </div>
          {!available.length && (
            <small>
              Drop a still image, paste into search or import a file.
            </small>
          )}
        </div>
      )}
      {refs.length > 0 && (
        <>
          <p>
            Use {refs.map((r) => "@" + r.slot).join(", ")} in the scene. The
            model receives guide previews. Screen images stay local for
            placement after generation.
          </p>
          <Review key={JSON.stringify(brief)} brief={brief} />
          <details>
            <summary>Save as a reusable set</summary>
            <div className="refHead">
              <input
                placeholder="Set name"
                aria-label="Set name"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button
                disabled={!name.trim() || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    setSets(await call("save-set", "", { ...brief, name }));
                    setName("");
                    report("Saved in this folder.");
                  } catch (e) {
                    report((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Save set
              </button>
            </div>
          </details>
        </>
      )}
      {error && <p role="status">{error}</p>}
    </section>
  );
}
