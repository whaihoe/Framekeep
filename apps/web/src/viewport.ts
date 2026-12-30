import type { Viewport } from "@xyflow/react";

// Keep another tab's zoom independent. Fit again if the board or window changed.
function key(archive: boolean) {
  return (
    (archive ? "framekeep:archive-view" : "framekeep:canvas-view") +
    (typeof location === "undefined" ? "" : location.search)
  );
}
export function rememberView(
  archive: boolean,
  board: string,
  viewport: Viewport,
) {
  try {
    sessionStorage.setItem(
      key(archive),
      JSON.stringify({
        board,
        width: window.innerWidth,
        height: window.innerHeight,
        viewport,
      }),
    );
  } catch {
    // Storage may be disabled. The canvas can still use its initial fit.
  }
}
export function savedView(
  archive: boolean,
  board: string,
): Viewport | undefined {
  try {
    const entry = JSON.parse(sessionStorage.getItem(key(archive)) || "null");
    if (
      entry?.board !== board ||
      entry.width !== window.innerWidth ||
      entry.height !== window.innerHeight
    )
      return;
    const { x, y, zoom } = entry.viewport;
    if ([x, y, zoom].every(Number.isFinite) && zoom >= 0.05 && zoom <= 2)
      return { x, y, zoom };
  } catch {
    return undefined;
  }
}
