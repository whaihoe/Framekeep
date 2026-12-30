export type Point = { x: number; y: number };
export type Screen = {
  radius?: number;
  corners: Point[];
  fit: "contain" | "cover" | "stretch";
};
export const defaultScreen: Screen = {
  fit: "contain",
  corners: [
    { x: 0.18, y: 0.16 },
    { x: 0.82, y: 0.16 },
    { x: 0.82, y: 0.72 },
    { x: 0.18, y: 0.72 },
  ],
};
export function geometry(screen: Screen, width: number, height: number) {
  const points = screen.corners.map(({ x, y }) => ({
    x: x * width,
    y: y * height,
  }));
  const [a, b, c, d] = points;
  const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  const w = (length(a, b) + length(d, c)) / 2,
    h = (length(a, d) + length(b, c)) / 2;
  const valid = points.every((p, i) => {
    const q = points[(i + 1) % 4],
      r = points[(i + 2) % 4];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 0.001;
  });
  return { points, valid, w, h, ratio: w / h };
}

export function homography(points: Point[]) {
  const [a, b, c, d] = points;
  const dx = b.x - c.x,
    dy = b.y - c.y,
    ex = d.x - c.x,
    ey = d.y - c.y;
  const px = a.x - b.x + c.x - d.x,
    py = a.y - b.y + c.y - d.y;
  const det = dx * ey - ex * dy;
  const g = (px * ey - ex * py) / det,
    k = (dx * py - px * dy) / det;
  const A = (1 + g) * (b.x - a.x),
    B = (1 + k) * (d.x - a.x);
  const C = (1 + g) * (b.y - a.y),
    D = (1 + k) * (d.y - a.y);
  return { A, B, C, D, g, k, a };
}
