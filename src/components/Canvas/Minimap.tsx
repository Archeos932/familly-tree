import type { LayoutNode } from "../../layout/types";
import type { ViewTransform } from "../../hooks/useZoomPan";

export interface MinimapProps {
  nodes: LayoutNode[];
  bounds: { minX: number; minY: number; width: number; height: number };
  view: ViewTransform;
  viewportW: number;
  viewportH: number;
  onPan: (view: ViewTransform) => void;
}

const MM_W = 180;
const MM_H = 130;

export function Minimap({ nodes, bounds, view, viewportW, viewportH, onPan }: MinimapProps) {
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  const pad = 8;
  const scale = Math.min(
    (MM_W - pad * 2) / bounds.width,
    (MM_H - pad * 2) / bounds.height
  );
  const toMiniX = (x: number) => (x - bounds.minX) * scale + pad;
  const toMiniY = (y: number) => (y - bounds.minY) * scale + pad;

  // rectangle du viewport courant, en coordonnées "monde"
  const worldMinX = -view.x / view.scale;
  const worldMinY = -view.y / view.scale;
  const worldW = viewportW / view.scale;
  const worldH = viewportH / view.scale;

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = (mx - pad) / scale + bounds.minX;
    const worldY = (my - pad) / scale + bounds.minY;
    onPan({
      scale: view.scale,
      x: viewportW / 2 - worldX * view.scale,
      y: viewportH / 2 - worldY * view.scale,
    });
  }

  return (
    <div className="minimap" aria-hidden="true">
      <svg width={MM_W} height={MM_H} onClick={handleClick}>
        {nodes
          .filter((n) => n.kind === "person")
          .map((n) => (
            <rect
              key={n.id}
              x={toMiniX(n.x - n.width / 2)}
              y={toMiniY(n.y - n.height / 2)}
              width={Math.max(1, n.width * scale)}
              height={Math.max(1, n.height * scale)}
              fill="var(--text-muted)"
              opacity={0.6}
            />
          ))}
        <rect
          x={toMiniX(worldMinX)}
          y={toMiniY(worldMinY)}
          width={worldW * scale}
          height={worldH * scale}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={1.5}
        />
      </svg>
    </div>
  );
}
