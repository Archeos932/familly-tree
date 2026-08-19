import { useEffect, useMemo, useRef, useState } from "react";
import type { LayoutResult } from "../../layout/types";
import type { TreeDoc } from "../../store/treeStore";
import { PersonCard } from "./PersonCard";
import { UnionNode } from "./UnionNode";
import { EdgeLayer } from "./EdgeLayer";
import { Minimap } from "./Minimap";
import { useZoomPan, type ViewTransform } from "../../hooks/useZoomPan";

export interface CanvasProps {
  layout: LayoutResult | null;
  doc: TreeDoc;
  selectedId: string | null;
  highlightedIds: Set<string>;
  onSelect: (id: string | null) => void;
  onOpenDetails: (id: string) => void;
  onCreateRoot: () => void;
  focusRequest: { id: string; token: number } | null;
  zoomToFitToken: number;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

export function Canvas({
  layout,
  doc,
  selectedId,
  highlightedIds,
  onSelect,
  onOpenDetails,
  onCreateRoot,
  focusRequest,
  zoomToFitToken,
  svgRef,
}: CanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { view, setView, onWheel, onPointerDown, onPointerMove, onPointerUp, onTouchStart, onTouchMove, onTouchEnd, zoomBy, zoomToFit } =
    useZoomPan();

  // survol : met en évidence la famille directe (conjoint·e, parents,
  // enfants) de la personne ou de l'union survolée (ou, à défaut,
  // sélectionnée) — aide à suivre les liens dans un arbre chargé sans avoir
  // à cliquer. `activeId` peut être un id de personne OU d'union.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const activeId = hoveredId ?? selectedId;
  const activePerson = activeId ? doc.persons[activeId] : undefined;
  // seulement défini quand l'élément actif est bien une personne (utilisé
  // pour repérer les arêtes de couple/filiation qui lui sont propres).
  const activePersonId = activePerson ? activeId : null;
  const activeUnionIds = useMemo(() => {
    const set = new Set<string>();
    if (activePerson) {
      for (const u of activePerson.unions) set.add(u);
      if (activePerson.unionParentale) set.add(activePerson.unionParentale);
    } else if (activeId && doc.unions[activeId]) {
      set.add(activeId);
    }
    return set;
  }, [activePerson, activeId, doc]);
  const familyPersonIds = useMemo(() => {
    const set = new Set<string>();
    for (const unionId of activeUnionIds) {
      const union = doc.unions[unionId];
      if (!union) continue;
      for (const p of union.partenaires) set.add(p);
      for (const e of union.enfants) set.add(e.personId);
    }
    if (activePersonId) set.add(activePersonId);
    return set;
  }, [activeUnionIds, activePersonId]);

  const bounds = useMemo(() => {
    if (!layout || layout.nodes.length === 0)
      return { minX: 0, minY: 0, width: 0, height: 0 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of layout.nodes) {
      minX = Math.min(minX, n.x - n.width / 2);
      maxX = Math.max(maxX, n.x + n.width / 2);
      minY = Math.min(minY, n.y - n.height / 2);
      maxY = Math.max(maxY, n.y + n.height / 2);
    }
    return { minX, minY, width: maxX - minX, height: maxY - minY };
  }, [layout]);

  const didInitialFit = useRef(false);
  useEffect(() => {
    if (!layout || didInitialFit.current || layout.nodes.length === 0) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    zoomToFit(bounds, wrap.clientWidth, wrap.clientHeight);
    didInitialFit.current = true;
  }, [layout, bounds, zoomToFit]);

  useEffect(() => {
    if (zoomToFitToken === 0) return;
    const wrap = wrapRef.current;
    if (!wrap || !layout) return;
    zoomToFit(bounds, wrap.clientWidth, wrap.clientHeight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomToFitToken]);

  useEffect(() => {
    if (!focusRequest || !layout) return;
    const node = layout.nodes.find((n) => n.id === focusRequest.id);
    const wrap = wrapRef.current;
    if (!node || !wrap) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    setView((v) => ({
      scale: Math.max(v.scale, 0.6),
      x: w / 2 - node.x * Math.max(v.scale, 0.6),
      y: h / 2 - node.y * Math.max(v.scale, 0.6),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.token]);

  const visibleNodes = useMemo(() => {
    if (!layout) return [];
    const wrap = wrapRef.current;
    const vw = wrap?.clientWidth ?? 2000;
    const vh = wrap?.clientHeight ?? 1200;
    const margin = 300;
    const worldMinX = -view.x / view.scale - margin;
    const worldMinY = -view.y / view.scale - margin;
    const worldMaxX = worldMinX + vw / view.scale + margin * 2;
    const worldMaxY = worldMinY + vh / view.scale + margin * 2;
    if (layout.nodes.length < 300) return layout.nodes;
    return layout.nodes.filter(
      (n) =>
        n.x + n.width / 2 >= worldMinX &&
        n.x - n.width / 2 <= worldMaxX &&
        n.y + n.height / 2 >= worldMinY &&
        n.y - n.height / 2 <= worldMaxY
    );
  }, [layout, view]);

  function handleBackgroundDoubleClick(e: React.MouseEvent<SVGSVGElement>) {
    if (e.target !== e.currentTarget) return;
    onCreateRoot();
  }

  function handleBackgroundClick(e: React.MouseEvent<SVGSVGElement>) {
    if (e.target === e.currentTarget) onSelect(null);
  }

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <svg
        className="tree-svg"
        ref={svgRef}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onDoubleClick={handleBackgroundDoubleClick}
        onClick={handleBackgroundClick}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          {layout && (
            <EdgeLayer
              edges={layout.edges}
              activePersonId={activePersonId}
              activeUnionIds={activeUnionIds}
            />
          )}
          {visibleNodes.map((n) => {
            if (n.kind === "virtual") return null;
            if (n.kind === "union") {
              const union = doc.unions[n.id];
              if (!union) return null;
              return (
                <UnionNode
                  key={n.id}
                  node={n}
                  union={union}
                  selected={selectedId === n.id}
                  highlighted={activeUnionIds.has(n.id)}
                  onSelect={onSelect}
                  onHoverChange={(hovering) => setHoveredId(hovering ? n.id : null)}
                />
              );
            }
            const person = doc.persons[n.id];
            if (!person) return null;
            return (
              <PersonCard
                key={n.id}
                node={n}
                person={person}
                selected={selectedId === n.id}
                highlighted={highlightedIds.has(n.id)}
                familyActive={familyPersonIds.has(n.id) && n.id !== activePersonId}
                onSelect={onSelect}
                onOpenDetails={onOpenDetails}
                onHoverChange={(hovering) => setHoveredId(hovering ? n.id : null)}
              />
            );
          })}
        </g>
      </svg>

      <div className="toolbar-group" style={{ position: "absolute", left: 12, bottom: 12 }}>
        <button className="btn" aria-label="Zoom arrière" onClick={() => zoomBy(0.8)}>
          −
        </button>
        <button className="btn" aria-label="Zoom avant" onClick={() => zoomBy(1.25)}>
          +
        </button>
      </div>

      {layout && layout.nodes.length > 0 && (
        <Minimap
          nodes={layout.nodes}
          bounds={bounds}
          view={view}
          viewportW={wrapRef.current?.clientWidth ?? 0}
          viewportH={wrapRef.current?.clientHeight ?? 0}
          onPan={(v: ViewTransform) => setView(v)}
        />
      )}

      {layout && layout.nodes.length === 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-muted)",
            fontSize: 14,
            pointerEvents: "none",
          }}
        >
          Double-cliquez pour créer la première personne
        </div>
      )}
    </div>
  );
}
