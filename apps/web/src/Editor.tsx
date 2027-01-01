import { ShotPreview } from "./ProjectBrief.tsx";
import type { ShotDirection } from "../../../packages/storage/src/mockup.ts";
import type { Brief } from "./References.tsx";
import { Organize } from "./Projects.tsx";
import { Direction } from "./Direction.tsx";
import { Inspect } from "./Inspect.tsx";
import { Corners, ScreenSettings } from "./Screen.tsx";
import { defaultScreen } from "../../../packages/pixels/src/screen.ts";
import { useDraft } from "./useDraft.ts";
import React, { useState, useRef, useEffect } from "react";
import {
  api,
  call,
  file,
  drawMask,
  context,
  selectColour,
  exportSize,
  type Edit,
  type Item,
} from "./client.ts";
import { Connections } from "./Connections.tsx";
import "./editor.css";

type Props = {
  remix: (brief: Brief) => void;
  partner?: string;
  item: Item;
  items: Item[];
  close: () => void;
  reload: () => void;
  refresh: (selected?: string) => Promise<void>;
};
export function Editor({
  remix,
  partner,
  item,
  items,
  close,
  refresh,
  reload,
}: Props) {
  const { id, title } = item;
  const others = items.filter((i) => i.id !== id && !i.archived);
  const [previous, setPrevious] = useState(id);
  const prior = items.find((i) => i.successor === id);
  const stale = item.parents.some((p) => {
    let current = items.find((i) => i.id === p);
    while (current?.successor)
      current = items.find((i) => i.id === current!.successor);
    return current && current.id !== id && current.id !== p;
  });
  const [name, setName] = useState(title);
  const [edit, setEdit] = useState<Edit>({
    mode: "merge",
    other: others[0]?.id || "",
    label: "",
    mask: "",
    prompt: "",
    scale: 40,
    angle: 0,
    x: 50,
    y: 50,
  });
  const [details, setDetails] = useState<{
    jobs: { id: string; state: string }[];
    recipe: Partial<Brief> & {
      artDirection?: ShotDirection;
      count?: number;
      edit?: Edit;
    };
  }>();
  const [ready, setReady] = useState(false);
  const [message, report] = useState("");
  const [busy, setBusy] = useState(false);
  const [tool, setTool] = useState("Keep");
  const [moving, setMoving] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState(36);
  const [zoom, setZoom] = useState(100);
  const [proof, setProof] = useState("");
  const [compare, setCompare] = useState("");
  const [original, setOriginal] = useState(false);
  const draft = useDraft(id, !!partner);
  const [checkpoints, setCheckpoints] = useState<
    { id: string; name: string; created: number }[]
  >([]);
  const [checkpointName, setCheckpointName] = useState("");
  const [choice, choose] = useState("");
  const changed = useRef(false);
  const [output, setOutput] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [redo, setRedo] = useState<string[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stroke = useRef<{ x: number; y: number; id: number } | null>(null);

  const [dimensions, setDimensions] = useState({ w: 0, h: 0 });
  const [drafts, setDrafts] = useState<
    { id: string; label: string; mask: string }[]
  >([]);
  const [cursor, setCursor] = useState<{
    x: number;
    y: number;
    diameter: number;
  }>();

  const viewport = useRef<HTMLDivElement>(null);
  const [sizeLimit, setSizeLimit] = useState(0);
  const [secondary, setSecondary] = useState<
    { id: string; mask: string; label: string }[]
  >([]);
  useEffect(() => {
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setSizeLimit(
          Math.min(width, (height * dimensions.w) / (dimensions.h || 1)),
        ),
      );
    });
    observer.observe(viewport.current!);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [dimensions]);
  useEffect(() => {
    let current = true;
    setSecondary([]);
    if (edit.mode === "merge" && edit.other)
      void call("selections", edit.other)
        .then((rows) => {
          if (current) setSecondary(rows);
        })
        .catch(() => report("Could not load secondary masks."));
    return () => {
      current = false;
    };
  }, [edit.other, edit.mode]);
  const show = compare || proof;
  function change(data: Partial<Edit>) {
    setProof("");
    setCompare("");
    report("");
    changed.current = true;
    setEdit((current) => ({ ...current, ...data }));
  }
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    report("");
    try {
      await fn();
    } catch (e) {
      report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    void work(async () => {
      const state = await call("details", id);
      if (state.draft?.mode === "place") setTool("Move");
      if (state.draft)
        setEdit({
          ...state.draft,
          other: state.draft.other || others[0]?.id || "",
        });
      if (state.jobs.length && !state.draft)
        setEdit((prev) => ({ ...prev, mode: "ai" }));
      if (partner) {
        setTool("Keep");
        setEdit((prev) => ({
          ...prev,
          mode: "merge",
          other: partner,
          second: undefined,
          secondName: undefined,
          priority: undefined,
        }));
      }
      draft.version.current = state.version;
      setCheckpoints(state.checkpoints);
      setDetails(state);
      setDrafts(state.selections ?? []);
    });
    return () => d.close();
  }, []);
  useEffect(() => {
    if (!details || !dimensions.w) return;
    void drawMask(canvas.current!, edit.mask)
      .then(() => {
        setReady(true);
      })
      .catch(() => report("Could not restore the selection."));
  }, [details, dimensions]);
  useEffect(() => {
    if (!ready || !changed.current) return;
    changed.current = false;
    draft.save(edit);
  }, [edit, ready]);
  useEffect(
    () => () => {
      if (proof) URL.revokeObjectURL(proof);
    },
    [proof],
  );
  function record() {
    const mask = canvas.current!.toDataURL().split(",")[1];
    setHistory((h) => [...h.slice(-15), edit.mask]);
    setRedo([]);
    change({ mask, priority: undefined });
  }
  async function replay(forward: boolean) {
    const from = forward ? redo : history;
    if (!from.length) return;
    const mask = from.at(-1)!;
    await drawMask(canvas.current!, mask);
    if (forward) {
      setHistory([...history, edit.mask]);
      setRedo(redo.slice(0, -1));
    } else {
      setRedo([...redo, edit.mask]);
      setHistory(history.slice(0, -1));
    }
    change({ mask });
  }
  function paint(e: React.PointerEvent<HTMLCanvasElement>, start: boolean) {
    const c = e.currentTarget;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * c.width) / rect.width,
      y = ((e.clientY - rect.top) * c.height) / rect.height;
    setCursor({
      x: e.clientX,
      y: e.clientY,
      diameter: (size * rect.width) / c.width,
    });
    if (
      !ready ||
      busy ||
      show ||
      original ||
      (!start && stroke.current?.id !== e.pointerId)
    )
      return;

    if (tool === "Move" && edit.mode === "place") {
      if (edit.screen) return;
      if (start) {
        c.setPointerCapture(e.pointerId);
        stroke.current = { x, y, id: e.pointerId };
      }
      setMoving({
        x: Math.round(Math.max(0, Math.min(100, (x / c.width) * 100))),
        y: Math.round(Math.max(0, Math.min(100, (y / c.height) * 100))),
      });
      return;
    }
    if (start) {
      if (e.button !== 0 || stroke.current) return;
      if (tool === "Select") {
        if (x >= 0 && y >= 0 && x < c.width && y < c.height) {
          selectColour(image.current!, c, x, y, size);
          record();
        }
        return;
      }
      c.setPointerCapture(e.pointerId);
    }
    const ctx = context(c);
    ctx.globalCompositeOperation =
      tool === "Erase" || e.altKey ? "destination-out" : "source-over";
    ctx.strokeStyle = "#08a37c";
    ctx.lineCap = "round";
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(stroke.current?.x ?? x, stroke.current?.y ?? y);
    ctx.lineTo(x + 0.001, y);
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
    stroke.current = { x, y, id: e.pointerId };
  }
  function finish(e: React.PointerEvent) {
    if (stroke.current?.id === e.pointerId) {
      stroke.current = null;
      if (moving) {
        change(moving);
        setMoving(null);
      } else record();
    }
    setCursor(undefined);
  }
  async function complete(child: string) {
    if (await draft.flush()) await refresh(child);
    else report("Branch saved. Resolve the draft before leaving.");
  }
  async function exit() {
    if (
      !(await draft.flush()) &&
      !confirm("Leave without saving the last changes?")
    )
      return;
    close();
  }
  async function preserve() {
    const latest = await call("checkpoint", id, {
      edit,
      name: checkpointName.trim() || "Recovered tab",
    });
    setCheckpoints(latest);
    setCheckpointName("");
    choose(latest[0].id);
  }
  function slider(
    label: string,
    key: "scale" | "angle" | "x" | "y",
    min: number,
    max: number,
  ) {
    return (
      <label>
        {label} · {edit[key]}
        {key === "angle" ? "°" : "%"}
        <input
          type="range"
          min={min}
          max={max}
          value={edit[key]}
          onChange={(e) => change({ [key]: Number(e.target.value) })}
        />
      </label>
    );
  }
  function blink(on: boolean) {
    setOriginal(on);
    setCursor(undefined);
  }
  const input =
    edit.mode !== "ai" && others.find((other) => other.id === edit.other);
  return (
    <dialog
      ref={dialog}
      aria-label="Image editor"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) void exit();
      }}
      onKeyDown={(e) => {
        if (
          ["INPUT", "TEXTAREA", "SELECT"].includes(
            (e.target as HTMLElement).tagName,
          )
        )
          return;
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          void replay(e.shiftKey);
        }
        if (e.key === "[" || e.key === "]")
          setSize((v) =>
            Math.min(255, Math.max(1, v + (e.key === "[" ? -5 : 5))),
          );
      }}
    >
      <div className="studio">
        <div className="topline">
          <button disabled={busy} onClick={exit}>
            ← Canvas
          </button>
          <input
            aria-label="Image name"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              if (name.trim() && name !== title)
                void work(async () => {
                  await call("rename", id, { title: name });
                  await refresh();
                });
            }}
          />
          <span role="status">{ready ? draft.status : "Loading…"}</span>
          <button
            disabled={busy || !ready}
            onClick={() =>
              work(async () => {
                if (!(await draft.flush())) return;
                await call("archive", id, { archived: true });
                await refresh();
                close();
              })
            }
          >
            Archive
          </button>
          {draft.error && (
            <div className="save-warning" role="alert">
              <span>{draft.error}</span>
              {draft.status === "Conflict" ? (
                <button
                  disabled={busy}
                  onClick={() =>
                    work(async () => {
                      await preserve();
                      reload();
                    })
                  }
                >
                  Keep both
                </button>
              ) : (
                <button disabled={busy} onClick={() => draft.retry(edit)}>
                  Retry save
                </button>
              )}
            </div>
          )}
        </div>
        <div className="workarea" inert={busy}>
          <div className="strip">
            {(edit.mode === "place"
              ? ["Move", "Keep", "Erase", "Select"]
              : ["Keep", "Erase", "Select"]
            ).map((t) => (
              <button
                key={t}
                aria-pressed={tool === t && !show}
                onClick={() => {
                  setTool(t);
                  setProof("");
                  setCompare("");
                }}
              >
                {t}
              </button>
            ))}
            {tool !== "Move" && (
              <label>
                {tool === "Select" ? "Tolerance" : "Brush"} {size}
                <input
                  aria-label="Tool size"
                  type="range"
                  min={1}
                  max={255}
                  value={size}
                  onChange={(e) => setSize(Number(e.target.value))}
                />
              </label>
            )}
            <button
              disabled={!history.length || busy}
              onClick={() => replay(false)}
            >
              Undo
            </button>
            <button
              disabled={!redo.length || busy}
              onClick={() => replay(true)}
            >
              Redo
            </button>
            <button
              disabled={!edit.mask}
              onClick={() => {
                context(canvas.current!).clearRect(
                  0,
                  0,
                  dimensions.w,
                  dimensions.h,
                );
                record();
              }}
            >
              Clear
            </button>
          </div>
          <div className="viewport" ref={viewport}>
            <div
              className="surface"
              style={{
                width: sizeLimit ? (sizeLimit * zoom) / 100 : "100%",
                aspectRatio: dimensions.w
                  ? dimensions.w + "/" + dimensions.h
                  : "auto",
              }}
            >
              <img
                ref={image}
                className="base"
                draggable={false}
                src={file(id)}
                alt={name}
                onLoad={(e) => {
                  const w = e.currentTarget.naturalWidth,
                    h = e.currentTarget.naturalHeight;
                  setDimensions({ w, h });
                  setSize(Math.max(1, Math.min(255, Math.round(w / 18))));
                }}
              />
              {edit.mode === "place" &&
                !edit.screen &&
                input &&
                !show &&
                !original && (
                  <img
                    src={file(input.id)}
                    alt="Asset position"
                    draggable={false}
                    className="placement"
                    style={{
                      left: (moving?.x ?? edit.x) + "%",
                      top: (moving?.y ?? edit.y) + "%",
                      transform:
                        "translate(-50%, -50%) rotate(" +
                        edit.angle +
                        "deg) scale(" +
                        edit.scale / 100 +
                        ")",
                    }}
                  />
                )}
              {show && !original && (
                <img className="proof" src={show} alt="Comparison" />
              )}
              <canvas
                ref={canvas}
                width={dimensions.w}
                height={dimensions.h}
                hidden={!!show || original}
                style={{ cursor: tool === "Move" ? "move" : "crosshair" }}
                aria-label="Paint protected pixels"
                onPointerDown={(e) => paint(e, true)}
                onPointerMove={(e) => paint(e, false)}
                onPointerUp={finish}
                onPointerCancel={finish}
                onLostPointerCapture={finish}
                onPointerLeave={() => setCursor(undefined)}
              />
              {edit.mode === "place" &&
                edit.screen &&
                !show &&
                !original &&
                tool === "Move" &&
                !busy &&
                ready && (
                  <Corners
                    displayWidth={(sizeLimit * zoom) / 100}
                    id={input ? input.id : undefined}
                    screen={edit.screen}
                    update={(screen) => change({ screen })}
                    {...dimensions}
                  />
                )}
            </div>
          </div>
          {cursor &&
            !show &&
            !original &&
            tool !== "Move" &&
            tool !== "Select" && (
              <div
                className="brush"
                style={{
                  left: cursor.x,
                  top: cursor.y,
                  width: cursor.diameter,
                  height: cursor.diameter,
                }}
              />
            )}
          <div className="strip bottom">
            <span>
              {dimensions.w} × {dimensions.h}
            </span>
            <button
              aria-label="Zoom out"
              onClick={() => setZoom(Math.max(25, zoom - 25))}
            >
              −
            </button>
            <button onClick={() => setZoom(100)}>{zoom}%</button>
            <button
              aria-label="Zoom in"
              onClick={() => setZoom(Math.min(600, zoom + 25))}
            >
              +
            </button>
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                blink(true);
              }}
              onPointerUp={() => blink(false)}
              onLostPointerCapture={() => blink(false)}
              onKeyDown={(e) => {
                if (e.key === " ") blink(true);
              }}
              onKeyUp={() => blink(false)}
              onBlur={() => blink(false)}
            >
              Hold original
            </button>
            {show && (
              <button
                onClick={() => {
                  setCompare("");
                  setProof("");
                }}
              >
                Back to mask
              </button>
            )}
          </div>
        </div>
        <aside aria-label="Edit settings" inert={busy || !ready}>
          {partner && (
            <div className="codex-box">
              <b>Combine images</b>
              <p>
                Paint what to keep from this image, or use Place to overlay the
                second. Save branch creates a child.
              </p>
            </div>
          )}
          <details className="checkpoints">
            <summary>
              Checkpoints
              {checkpoints.length ? " (" + checkpoints.length + ")" : ""}
            </summary>
            <p>
              Save this mask, prompt and placement together. Restoring keeps a
              copy of your current draft.
            </p>
            <div className="row">
              <input
                aria-label="Checkpoint name"
                value={checkpointName}
                onChange={(e) => setCheckpointName(e.target.value)}
                placeholder="Version name"
                maxLength={80}
              />
              <button
                disabled={!checkpointName.trim()}
                onClick={() => work(preserve)}
              >
                Save
              </button>
            </div>
            {!!checkpoints.length && (
              <>
                <select
                  aria-label="Saved checkpoints"
                  value={choice}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Choose a version…</option>
                  {checkpoints.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name} · {new Date(c.created).toLocaleString()}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!choice}
                  onClick={() =>
                    work(async () => {
                      if (!(await draft.flush())) return;
                      await call("restore", id, {
                        checkpoint: choice,
                        version: draft.version.current,
                      });
                      reload();
                    })
                  }
                >
                  Restore checkpoint
                </button>
              </>
            )}
          </details>
          {details?.recipe.references?.length ? (
            <div className="codex-box">
              <b>Reference brief</b>
              <p>{details.recipe.prompt}</p>
              {details.recipe.references.map((r) => (
                <div key={r.slot}>
                  <p>
                    @{r.slot} · {r.role} ·{" "}
                    {items.find((i) => i.id === r.id)?.title}
                  </p>
                  {r.role === "Screen" && (
                    <button
                      onClick={() => {
                        if (!others.some((i) => i.id === r.id)) {
                          report("Restore the screenshot first.");
                          return;
                        }
                        setTool("Move");
                        change({
                          mode: "place",
                          other: r.id,
                          screen: defaultScreen,
                        });
                      }}
                    >
                      Place original screen @{r.slot}
                    </button>
                  )}
                </div>
              ))}
              <button
                onClick={() =>
                  work(async () => {
                    if (await draft.flush())
                      remix({
                        prompt: details.recipe.prompt ?? "",
                        references: details.recipe.references!,
                      });
                  })
                }
              >
                Reuse brief
              </button>
            </div>
          ) : null}
          {details?.recipe.artDirection && (
            <ShotPreview
              prompt={details.recipe.prompt ?? ""}
              snapshot={details.recipe.artDirection}
            />
          )}{" "}
          <Organize id={id} title={title} />
          <Direction id={id} />
          {[prior?.id, item.successor].map(
            (target, i) =>
              target && (
                <button
                  key={target}
                  onClick={() =>
                    work(async () => {
                      if (await draft.flush()) await refresh(target);
                    })
                  }
                >
                  {i ? "Next version" : "Previous version"}
                </button>
              ),
          )}
          {stale && !item.successor && item.parents.length === 2 && (
            <button
              onClick={() =>
                work(async () => {
                  if (await draft.flush())
                    await complete((await call("reapply", id)).child);
                })
              }
            >
              Reapply with latest sources
            </button>
          )}
          {details?.recipe.count !== undefined && details.recipe.count > 0 && (
            <p className="verified">
              {details.recipe.count.toLocaleString()} protected pixels verified
            </p>
          )}
          {(prior || item.parents.length > 0) && (
            <details>
              <summary>Pixel differences</summary>
              {[...new Set([prior?.id, ...item.parents])].map(
                (other) =>
                  other && (
                    <button
                      key={other}
                      onClick={() =>
                        work(async () => {
                          const result = await call("difference", id, {
                            other,
                          });
                          setCompare("");
                          setProof(result.url);
                          report(
                            result.changed.toLocaleString() +
                              " changed pixels in red · native RGBA",
                          );
                        })
                      }
                    >
                      {other === prior?.id
                        ? "Changes from previous version"
                        : (items.find((i) => i.id === other)?.title ??
                          "Source")}
                    </button>
                  ),
              )}
            </details>
          )}
          {item.parents.map((parent, i) => (
            <button
              key={parent}
              aria-pressed={compare === file(parent)}
              onClick={() =>
                setCompare(compare === file(parent) ? "" : file(parent))
              }
            >
              Compare parent {i + 1}
            </button>
          ))}
          {details?.recipe.edit && (
            <button
              onClick={() => {
                const parent = item.parents[0];
                void work(async () => {
                  if (await draft.flush()) await refresh(parent);
                });
              }}
            >
              Open source draft
            </button>
          )}
          {details?.recipe.edit && (
            <button
              onClick={() =>
                work(async () => {
                  const parent = item.parents[0];
                  if (items.find((i) => i.id === parent)?.archived)
                    throw new Error("Restore the source from Archive first.");
                  if (!(await draft.flush())) return;
                  const current = await call("details", parent);
                  if (
                    !confirm(
                      "Use this recipe on the source? Its previous draft will be kept as a checkpoint.",
                    )
                  )
                    return;
                  await call("draft", parent, {
                    edit: details.recipe.edit,
                    version: current.version,
                    reuse: true,
                  });
                  await refresh(parent);
                })
              }
            >
              Reuse this recipe
            </button>
          )}
          <div className="tabs">
            {(["merge", "place", "ai"] as const).map((mode, i) => (
              <button
                key={mode}
                aria-pressed={edit.mode === mode}
                onClick={() => {
                  setTool(mode === "place" ? "Move" : "Keep");
                  change({ mode });
                }}
              >
                {["Merge", "Place", "AI edit"][i]}
              </button>
            ))}
          </div>
          <p>
            {edit.mode === "place"
              ? edit.screen
                ? "Use Move to line up the four corners. Arrow keys adjust one pixel. Paint Keep over foreground objects. Preview to check the screen."
                : "Drag to place. Paint what stays in front, then preview the final overlap."
              : tool === "Select"
                ? "Click a colour to keep connected pixels within the tolerance."
                : "Paint the area to keep. Everything outside the green selection can change."}
          </p>
          {edit.mask && (
            <details>
              <summary>Alignment & edges</summary>
              {edit.mode !== "place" && !edit.second && (
                <label>
                  Candidate fit
                  <select
                    value={edit.alignment ?? ""}
                    onChange={(e) =>
                      change({
                        alignment:
                          (e.target.value as Edit["alignment"]) || undefined,
                      })
                    }
                  >
                    <option value="">
                      {edit.mode === "ai" ? "Exact size" : "Centre crop"}
                    </option>
                    <option value="register">Scale and align background</option>
                    <option value="fill">Scale to fit</option>
                    <option value="cover">Crop to fill</option>
                  </select>
                </label>
              )}
              <label>
                Soften inside edge · {edit.feather ?? 0} px
                <input
                  type="range"
                  min="0"
                  max="64"
                  value={edit.feather ?? 0}
                  onChange={(e) => change({ feather: Number(e.target.value) })}
                />
              </label>
            </details>
          )}
          <Inspect
            id={id}
            label={edit.label}
            onMask={async (mask) => {
              await drawMask(canvas.current!, mask);
              record();
              setTool("Keep");
            }}
            onScreen={(corners) => {
              setTool("Move");
              change({ mode: "place", screen: { corners, fit: "contain" } });
            }}
          />
          <div className="row">
            <button
              disabled={!edit.mask}
              onClick={() => {
                const c = canvas.current!;
                const ctx = context(c);
                const data = ctx.getImageData(0, 0, c.width, c.height);
                for (let i = 0; i < data.data.length; i += 4) {
                  data.data.set([8, 163, 124, 255 - data.data[i + 3]], i);
                }
                ctx.putImageData(data, 0, 0);
                record();
              }}
            >
              Invert mask
            </button>
          </div>
          <label>
            Selection name
            <input
              placeholder="e.g. Bottle label"
              maxLength={80}
              value={edit.label}
              onChange={(e) => change({ label: e.target.value })}
            />
          </label>
          <div className="row">
            <button
              disabled={!ready || !edit.mask || !edit.label.trim()}
              onClick={() =>
                work(async () => {
                  if (
                    drafts.some((d) => d.label === edit.label.trim()) &&
                    !confirm(
                      "Replace this named selection? Existing branches stay unchanged.",
                    )
                  )
                    return;
                  setDrafts(await call("pin", id, { edit }));
                  report("Selection saved.");
                })
              }
            >
              Save selection
            </button>
            {!!drafts.length && (
              <select
                aria-label="Saved selections"
                value=""
                onChange={(e) => {
                  const pick = drafts.find((d) => d.id === e.target.value);
                  if (pick)
                    void work(async () => {
                      await drawMask(canvas.current!, pick.mask);
                      record();
                      change({ label: pick.label });
                    });
                }}
              >
                <option value="">Reuse…</option>
                {drafts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          {edit.mode === "ai" ? (
            details && (
              <Connections
                items={others}
                refresh={() => refresh()}
                key={id}
                id={id}
                edit={edit}
                change={change}
                jobs={details.jobs}
                complete={complete}
                report={report}
              />
            )
          ) : (
            <>
              <label>
                {edit.mode === "merge"
                  ? "Replace the rest with"
                  : "Place asset"}
                <select
                  value={edit.other}
                  onChange={(e) =>
                    change({
                      other: e.target.value,
                      second: undefined,
                      secondName: undefined,
                      priority: undefined,
                    })
                  }
                >
                  {!input && <option value="">Choose another image</option>}
                  {others.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title} · {o.id.slice(0, 4)}
                    </option>
                  ))}
                </select>
              </label>
              {input ? (
                <img className="thumb" alt={input.title} src={api + input.id} />
              ) : (
                <p>Import a second PNG on the canvas.</p>
              )}
              {edit.mode === "place" ? (
                <>
                  <div className="tabs">
                    <button
                      aria-pressed={!edit.screen}
                      onClick={() => {
                        setTool("Move");
                        change({ screen: undefined });
                      }}
                    >
                      Free
                    </button>
                    <button
                      aria-pressed={!!edit.screen}
                      onClick={() => {
                        setTool("Move");
                        change({ screen: edit.screen ?? defaultScreen });
                      }}
                    >
                      Screen
                    </button>
                  </div>
                  {edit.screen ? (
                    <ScreenSettings
                      scene={id}
                      masked={!!edit.mask}
                      screen={edit.screen}
                      id={input ? input.id : undefined}
                      update={(screen) => change({ screen })}
                      {...dimensions}
                    />
                  ) : (
                    <>
                      {slider("Scale", "scale", 5, 150)}
                      {slider("Rotation", "angle", -180, 180)}
                      {slider("Horizontal", "x", 0, 100)}
                      {slider("Vertical", "y", 0, 100)}
                    </>
                  )}
                </>
              ) : (
                <>
                  {secondary.length > 0 && (
                    <label>
                      Also protect from this image
                      <select
                        value={edit.secondName ?? ""}
                        onChange={(e) => {
                          const choice = secondary.find(
                            (s) => s.label === e.target.value,
                          );
                          change({
                            second: choice?.mask,
                            secondName: choice?.label,
                            priority: undefined,
                          });
                        }}
                      >
                        <option value="">No second lock</option>
                        {secondary.map((s) => (
                          <option key={s.id}>{s.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {edit.second ? (
                    <label>
                      Which image goes on top?
                      <select
                        value={edit.priority || ""}
                        onChange={(e) =>
                          change({
                            priority:
                              (e.target.value as Edit["priority"]) || undefined,
                          })
                        }
                      >
                        <option value="">Ask on overlap</option>
                        <option value="first">Original image</option>
                        <option value="second">Second image</option>
                      </select>
                    </label>
                  ) : (
                    <p>The second image fills the frame with a centred crop.</p>
                  )}
                </>
              )}
              <div className="row">
                <button
                  disabled={!ready || busy || !input}
                  onClick={() =>
                    work(async () => {
                      setCompare("");
                      setProof(await call("proof", id, { edit }));
                    })
                  }
                >
                  Preview
                </button>
                <button
                  className="primary"
                  disabled={!ready || busy || !input}
                  onClick={() =>
                    work(async () => {
                      if (!(await draft.flush())) return;
                      const result = await call("apply", id, { edit });
                      await complete(result.child);
                    })
                  }
                >
                  Save branch
                </button>
              </div>
              {!item.successor && !partner && (
                <details>
                  <summary>Save as a version</summary>
                  <label>
                    Update card
                    <select
                      value={previous}
                      onChange={(e) => setPrevious(e.target.value)}
                    >
                      <option value={id}>This image</option>
                      {items
                        .filter(
                          (i) =>
                            i.parents[0] === id &&
                            !i.archived &&
                            !i.successor &&
                            i.parents.length === 2,
                        )
                        .map((i) => (
                          <option value={i.id} key={i.id}>
                            {i.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <p>
                    Keep the earlier image in version history. Linked placements
                    can be updated separately.
                  </p>
                  <button
                    disabled={!ready || busy || !input}
                    onClick={() =>
                      work(async () => {
                        if (await draft.flush())
                          await complete(
                            (await call("version", id, { edit, previous }))
                              .child,
                          );
                      })
                    }
                  >
                    Save version
                  </button>
                </details>
              )}
            </>
          )}
          {busy && <p>Working…</p>}
          {message && <p role="alert">{message}</p>}
          <div className="export">
            <label>
              Export saved image
              <select
                value={output}
                onChange={(e) => setOutput(Number(e.target.value))}
              >
                <option value={0}>Original size</option>
                <option value={64 / 45}>Portfolio · 1920 × 1350</option>
                <option value={1}>Square · 1:1</option>
                <option value={0.8}>Portrait · 4:5</option>
                <option value={0.5625}>Story · 9:16</option>
              </select>
            </label>
            {output ? (
              <>
                <p>
                  {output === 64 / 45
                    ? "Centre crop with 135 px above and below the widescreen cut."
                    : "Resized with transparent padding. Exact pixels may change."}
                </p>
                <button
                  onClick={() => work(() => exportSize(id, name, output))}
                >
                  Download resized PNG
                </button>
                {output === 64 / 45 && (
                  <button
                    onClick={() =>
                      work(() => exportSize(id, name, output, true))
                    }
                  >
                    Download WebP
                  </button>
                )}
              </>
            ) : (
              <a
                download={name.replace(/\.png$/i, "") + ".png"}
                href={file(id)}
              >
                Download PNG
              </a>
            )}
          </div>
        </aside>
      </div>
    </dialog>
  );
}
