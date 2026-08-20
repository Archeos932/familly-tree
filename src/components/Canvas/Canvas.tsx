import { useEffect, useMemo, useRef, useState } from "react";
import type { LayoutResult } from "../../layout/types";
import type { TreeDoc } from "../../store/treeStore";
import type { KinshipPath } from "../../utils/kinship";
import { PersonCard } from "./PersonCard";
import { UnionNode } from "./UnionNode";
import { EdgeLayer } from "./EdgeLayer";
import { Minimap } from "./Minimap";
import { useZoomPan, type ViewTransform } from "../../hooks/useZoomPan";

export type GenerationRefMode = "off" | "root" | "leaves" | "selected";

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
  generationMode?: GenerationRefMode;
  /** Chemin de parenté à mettre en évidence sur l'arbre (cf. panneau de
   * détails, "Lien de parenté avec…"). */
  path?: KinshipPath | null;
  /** Désactive l'allègement "hors-écran" des cartes (normalement appliqué
   * au-delà de 300 nœuds pour la fluidité du défilement) : nécessaire pour
   * qu'un export image contienne bien tout l'arbre, pas seulement la
   * portion actuellement affichée à l'écran. */
  forceRenderAll?: boolean;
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
  generationMode = "off",
  path,
  forceRenderAll = false,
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

  // Repère de génération affiché en médaillon sur chaque carte : "depuis la
  // racine" (numéro absolu), "depuis les feuilles" (distance à la rangée la
  // plus basse de tout l'arbre) ou "depuis la personne sélectionnée" (écart
  // signé, 0 pour elle-même) — ce dernier mode reste vide tant que rien
  // n'est sélectionné plutôt que de retomber sur un autre mode.
  const generationInfo = useMemo(() => {
    const map = new Map<string, { label: string; title: string }>();
    if (!layout || generationMode === "off") return map;
    const genCount = layout.generationCount;
    let refGen: number | undefined;
    if (generationMode === "selected") {
      refGen = selectedId ? layout.nodes.find((n) => n.id === selectedId)?.generation : undefined;
      if (refGen === undefined) return map;
    }
    for (const n of layout.nodes) {
      if (n.kind !== "person") continue;
      if (generationMode === "root") {
        map.set(n.id, {
          label: `G${n.generation}`,
          title: `Génération ${n.generation} sur ${genCount} (depuis la racine)`,
        });
      } else if (generationMode === "leaves") {
        const fromBottom = genCount - 1 - n.generation;
        map.set(n.id, {
          label: `G${fromBottom}`,
          title: `${fromBottom} génération${fromBottom > 1 ? "s" : ""} au-dessus de la rangée la plus basse de l'arbre`,
        });
      } else if (generationMode === "selected" && refGen !== undefined) {
        const delta = n.generation - refGen;
        const label = delta === 0 ? "0" : delta > 0 ? `+${delta}` : `${delta}`;
        const title =
          delta === 0
            ? "Même génération que la personne sélectionnée"
            : delta > 0
              ? `${delta} génération${delta > 1 ? "s" : ""} en dessous de la personne sélectionnée`
              : `${-delta} génération${-delta > 1 ? "s" : ""} au-dessus de la personne sélectionnée`;
        map.set(n.id, { label, title });
      }
    }
    return map;
  }, [layout, generationMode, selectedId]);

  // Chemin de parenté à mettre en évidence : ensembles de nœuds/arêtes
  // touchés, calculés une fois pour être réutilisés par le rendu des
  // cartes/unions et par EdgeLayer. La clé d'arête `unionId::personId`
  // correspond exactement au format des ids d'arêtes du moteur de layout
  // (`partner:<union>:<personne>` / arêtes union→enfant), qu'elles soient
  // directes ou fractionnées par des nœuds virtuels (mariage traversant
  // plusieurs générations) — les deux extrémités de chaque tronçon du
  // chemin sont donc couvertes sans avoir à connaître ce détail de routage.
  const pathHighlight = useMemo(() => {
    if (!path) return null;
    const personIds = new Set(path.personIds);
    const unionIds = new Set(path.unionIds);
    const edgeKeys = new Set<string>();
    for (let i = 0; i < path.unionIds.length; i++) {
      const unionId = path.unionIds[i];
      edgeKeys.add(`${unionId}::${path.personIds[i]}`);
      edgeKeys.add(`${unionId}::${path.personIds[i + 1]}`);
    }
    return { personIds, unionIds, edgeKeys };
  }, [path]);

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
    if (!path || !layout) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const pathNodes = layout.nodes.filter((n) => n.kind !== "virtual" && pathHighlight?.personIds.has(n.id));
    if (pathNodes.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of pathNodes) {
      minX = Math.min(minX, n.x - n.width / 2);
      maxX = Math.max(maxX, n.x + n.width / 2);
      minY = Math.min(minY, n.y - n.height / 2);
      maxY = Math.max(maxY, n.y + n.height / 2);
    }
    zoomToFit(
      { minX, minY, width: maxX - minX, height: maxY - minY },
      wrap.clientWidth,
      wrap.clientHeight
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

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
    if (forceRenderAll || layout.nodes.length < 300) return layout.nodes;
    const wrap = wrapRef.current;
    const vw = wrap?.clientWidth ?? 2000;
    const vh = wrap?.clientHeight ?? 1200;
    const margin = 300;
    const worldMinX = -view.x / view.scale - margin;
    const worldMinY = -view.y / view.scale - margin;
    const worldMaxX = worldMinX + vw / view.scale + margin * 2;
    const worldMaxY = worldMinY + vh / view.scale + margin * 2;
    return layout.nodes.filter(
      (n) =>
        n.x + n.width / 2 >= worldMinX &&
        n.x - n.width / 2 <= worldMaxX &&
        n.y + n.height / 2 >= worldMinY &&
        n.y - n.height / 2 <= worldMaxY
    );
  }, [layout, view, forceRenderAll]);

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
              pathEdgeKeys={pathHighlight?.edgeKeys}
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
                  onPath={!!pathHighlight?.unionIds.has(n.id)}
                  onSelect={onSelect}
                  onHoverChange={(hovering) => setHoveredId(hovering ? n.id : null)}
                />
              );
            }
            const person = doc.persons[n.id];
            if (!person) return null;
            const genInfo = generationInfo.get(n.id);
            return (
              <PersonCard
                key={n.id}
                node={n}
                person={person}
                selected={selectedId === n.id}
                highlighted={highlightedIds.has(n.id)}
                familyActive={familyPersonIds.has(n.id) && n.id !== activePersonId}
                onPath={!!pathHighlight?.personIds.has(n.id)}
                generationLabel={genInfo?.label}
                generationTitle={genInfo?.title}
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
