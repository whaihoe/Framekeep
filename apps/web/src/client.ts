import type { Guide } from "./References.tsx";
import type { Screen } from "../../../packages/pixels/src/screen.ts";
export type Item = {
  width?: number;
  height?: number;
  references?: string[];
  referenceSlots?: Record<string, number>;
  successor?: string;
  id: string;
  title: string;
  position: { x: number; y: number };
  parents: string[];
  archived: boolean;
  waiting: number;
};
export type Edit = {
  guides?: Guide[];
  alignment?: "cover" | "fill" | "register";
  feather?: number;
  mode: "merge" | "place" | "ai";
  second?: string;
  secondName?: string;
  priority?: "first" | "second";
  other: string;
  label: string;
  mask: string;
  prompt: string;
  screen?: Screen;
  scale: number;
  angle: number;
  x: number;
  y: number;
};
export const workspace =
  new URLSearchParams(location.search).get("project") || "default";
export const rootApi = "/api/images/";
export const api =
  workspace === "default"
    ? rootApi
    : rootApi + "p/" + encodeURIComponent(workspace) + "/";
export const file = (id: string) => api + "file?id=" + id;
export class Conflict extends Error {}
export async function call(action: string, id: string, data: object = {}) {
  const response = await fetch(
    ([
      "projects",
      "new-project",
      "folders",
      "rename-folder",
      "copy-image",
    ].includes(action)
      ? rootApi
      : api) +
      action +
      "?id=" +
      id,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
  if (response.status === 409)
    throw new Conflict((await response.json()).error);
  if (!response.ok)
    throw new Error(
      (await response.json()).error || "Could not complete the request.",
    );
  if (action === "difference")
    return {
      changed: Number(response.headers.get("X-Changed-Pixels")),
      url: URL.createObjectURL(await response.blob()),
    };
  if (action === "proof" || action === "outbound")
    return URL.createObjectURL(await response.blob());
  return response.json();
}
async function load(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
export function context(canvas: HTMLCanvasElement) {
  return canvas.getContext("2d", { willReadFrequently: true })!;
}
export async function drawMask(canvas: HTMLCanvasElement, mask: string) {
  const image = mask ? await load("data:image/png;base64," + mask) : null;
  const ctx = context(canvas);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (image) ctx.drawImage(image, 0, 0);
}
export function selectColour(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  tolerance: number,
) {
  const { width: w, height: h } = canvas;
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const src = context(tmp);
  src.drawImage(img, 0, 0, w, h);
  const pixels = src.getImageData(0, 0, w, h).data;
  const ctx = context(canvas);
  const out = ctx.getImageData(0, 0, w, h);
  const start = Math.floor(y) * w + Math.floor(x);
  const queue = new Uint32Array(w * h),
    seen = new Uint8Array(w * h);
  let first = 0,
    last = 0;
  function include(i: number) {
    if (seen[i]) return;
    seen[i] = 1;
    for (let c = 0; c < 4; c++)
      if (Math.abs(pixels[4 * i + c] - pixels[start * 4 + c]) > tolerance)
        return;
    queue[last++] = i;
  }
  include(start);
  while (first < last) {
    const i = queue[first++];
    out.data.set([8, 163, 124, 255], 4 * i);
    if (i % w) include(i - 1);
    if (i % w < w - 1) include(i + 1);
    if (i >= w) include(i - w);
    if (i < w * (h - 1)) include(i + w);
  }
  ctx.putImageData(out, 0, 0);
}
export async function exportSize(
  id: string,
  title: string,
  ratio: number,
  webp = false,
) {
  const img = await load(file(id));
  const canvas = document.createElement("canvas");
  const portfolio = ratio === 64 / 45;
  canvas.width = portfolio ? 1920 : 1080;
  canvas.height = Math.round(canvas.width / ratio);
  const ctx = context(canvas);
  const scale = (portfolio ? Math.max : Math.min)(
    canvas.width / img.width,
    canvas.height / img.height,
  );
  ctx.drawImage(
    img,
    (canvas.width - img.width * scale) / 2,
    (canvas.height - img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  );
  const anchor = document.createElement("a");
  anchor.href = webp
    ? canvas.toDataURL("image/webp", 0.94)
    : canvas.toDataURL();
  anchor.download =
    title.replace(/\.png$/i, "") +
    "-" +
    canvas.height +
    (anchor.href.startsWith("data:image/webp") ? ".webp" : ".png");
  anchor.click();
}
