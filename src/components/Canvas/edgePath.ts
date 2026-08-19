import type { Point } from "../../layout/types";

/** Convertit une polyligne orthogonale en chemin SVG à coins arrondis. */
export function pointsToRoundedPath(points: Point[], radius = 14): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];

    const distPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const distNext = Math.hypot(next.x - cur.x, next.y - cur.y);
    const rPrev = Math.min(radius, distPrev / 2);
    const rNext = Math.min(radius, distNext / 2);

    const inPoint = {
      x: cur.x - ((cur.x - prev.x) / (distPrev || 1)) * rPrev,
      y: cur.y - ((cur.y - prev.y) / (distPrev || 1)) * rPrev,
    };
    const outPoint = {
      x: cur.x + ((next.x - cur.x) / (distNext || 1)) * rNext,
      y: cur.y + ((next.y - cur.y) / (distNext || 1)) * rNext,
    };

    d += ` L ${inPoint.x} ${inPoint.y} Q ${cur.x} ${cur.y} ${outPoint.x} ${outPoint.y}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}
