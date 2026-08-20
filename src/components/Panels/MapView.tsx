import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TreeDoc } from "../../store/treeStore";
import type { LayoutResult } from "../../layout/types";
import {
  buildMigrationEdges,
  computeClusterBounds,
  generationColor,
  groupByBirthPlace,
} from "../../utils/geoStats";
import { geocodePlaces, getCachedGeocode, type GeoPoint, type GeocodeProgress } from "../../utils/geocode";
import { geometryToSvgPath, projectEquirectangular } from "../../utils/mapProjection";
import { useZoomPan } from "../../hooks/useZoomPan";

const MAP_W = 720;
const MAP_H = 360;

function radiusFor(count: number): number {
  return Math.min(18, 4 + Math.sqrt(count) * 3);
}

/** Silhouette des terres émergées (Natural Earth, résolution 110m — le plus
 * léger des trois jeux fournis par world-atlas, ~55 Ko) chargée à la
 * demande (seulement à l'ouverture de ce panneau) pour ne pas alourdir le
 * chargement initial de l'application. */
function useLandPath(): string | null {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [topojson, worldModule] = await Promise.all([
        import("topojson-client"),
        import("world-atlas/land-110m.json"),
      ]);
      const topology = worldModule.default as unknown as Parameters<typeof topojson.feature>[0];
      const land = topojson.feature(topology, topology.objects.land) as unknown as {
        features: { geometry: { type: "Polygon" | "MultiPolygon"; coordinates: unknown } }[];
      };
      const d = land.features
        .map((f) => geometryToSvgPath(f.geometry as Parameters<typeof geometryToSvgPath>[0], MAP_W, MAP_H))
        .join(" ");
      if (!cancelled) setPath(d);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return path;
}

export function MapView({
  doc,
  layout,
  onClose,
  onFocus,
}: {
  doc: TreeDoc;
  layout: LayoutResult | null;
  onClose: () => void;
  onFocus: (id: string) => void;
}) {
  const groups = useMemo(() => groupByBirthPlace(doc), [doc]);
  const landPath = useLandPath();
  const [geocoded, setGeocoded] = useState<Map<string, GeoPoint | null>>(new Map());
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<GeocodeProgress | null>(null);
  const [showMigrations, setShowMigrations] = useState(true);

  const wrapRef = useRef<HTMLDivElement>(null);
  const { view, onWheel, onPointerDown, onPointerMove, onPointerUp, onTouchStart, onTouchMove, onTouchEnd, zoomBy, zoomToFit } =
    useZoomPan();

  const personGenerations = useMemo(() => {
    const map = new Map<string, number>();
    if (layout) for (const n of layout.nodes) if (n.kind === "person") map.set(n.id, n.generation);
    return map;
  }, [layout]);

  /** Centre/zoome la vue sur la zone la plus dense en données géolocalisées
   * (plutôt que le rectangle englobant de tous les points, cf.
   * computeClusterBounds) — ex : la plupart des ancêtres nés en France,
   * la vue s'ouvre directement sur l'Europe plutôt que sur le monde entier. */
  function fitToData(geoMap: Map<string, GeoPoint | null>) {
    const wrap = wrapRef.current;
    if (!wrap || wrap.clientWidth === 0 || wrap.clientHeight === 0) return;
    const points = groups
      .map((g) => {
        const pt = geoMap.get(g.place);
        return pt ? { lat: pt.lat, lon: pt.lon, weight: g.personIds.length } : null;
      })
      .filter((p): p is { lat: number; lon: number; weight: number } => p !== null);

    if (points.length === 0) {
      zoomToFit({ minX: 0, minY: 0, width: MAP_W, height: MAP_H }, wrap.clientWidth, wrap.clientHeight, 20);
      return;
    }
    const bounds = computeClusterBounds(points)!;
    const topLeft = projectEquirectangular(bounds.maxLat, bounds.minLon, MAP_W, MAP_H);
    const bottomRight = projectEquirectangular(bounds.minLat, bounds.maxLon, MAP_W, MAP_H);
    zoomToFit(
      { minX: topLeft.x, minY: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y },
      wrap.clientWidth,
      wrap.clientHeight,
      40
    );
  }

  // Au montage : relit uniquement le cache local (aucune requête réseau)
  // pour afficher instantanément ce qui a déjà été géolocalisé lors d'une
  // session précédente, puis cadre la vue dessus.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = new Map<string, GeoPoint | null>();
      for (const g of groups) {
        const cached = await getCachedGeocode(g.place);
        if (cached !== undefined) map.set(g.place, cached);
      }
      if (!cancelled) {
        setGeocoded(map);
        fitToData(map);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const foundGroups = useMemo(
    () => groups.filter((g) => { const pt = geocoded.get(g.place); return pt !== undefined && pt !== null; }),
    [groups, geocoded]
  );
  const notFoundGroups = useMemo(() => groups.filter((g) => geocoded.get(g.place) === null), [groups, geocoded]);
  const pendingPlaces = groups.map((g) => g.place).filter((place) => !geocoded.has(place));

  const migrationEdges = useMemo(
    () => (showMigrations ? buildMigrationEdges(doc, geocoded, personGenerations) : []),
    [doc, geocoded, personGenerations, showMigrations]
  );
  const migrationGenRange = useMemo(() => {
    if (migrationEdges.length === 0) return null;
    const gens = migrationEdges.map((e) => e.generation);
    return { min: Math.min(...gens), max: Math.max(...gens) };
  }, [migrationEdges]);

  async function handleGeocode() {
    setLoading(true);
    try {
      const resolved = await geocodePlaces(pendingPlaces, setProgress);
      const next = new Map(geocoded);
      for (const [place, point] of resolved) next.set(place, point);
      setGeocoded(next);
      fitToData(next);
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }

  return createPortal(
    <div className="map-fullscreen">
      <div className="map-toolbar">
        <strong style={{ fontSize: 14 }}>🗺 Carte des lieux de naissance</strong>
        {groups.length > 0 && pendingPlaces.length > 0 && (
          <button className="btn" disabled={loading} onClick={handleGeocode}>
            📍 Localiser {pendingPlaces.length} lieu{pendingPlaces.length > 1 ? "x" : ""}
          </button>
        )}
        {loading && progress && (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {progress.done} / {progress.total}{progress.currentPlace ? ` — ${progress.currentPlace}` : ""}
          </span>
        )}
        {migrationEdges.length > 0 && (
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
            <input type="checkbox" checked={showMigrations} onChange={(e) => setShowMigrations(e.target.checked)} />
            Migrations ({migrationEdges.length})
          </label>
        )}
        <button className="btn" onClick={() => fitToData(geocoded)} title="Recentrer sur les données">
          🎯 Centrer
        </button>
        <div className="toolbar-spacer" />
        <button className="btn" onClick={onClose} aria-label="Fermer la carte">✕ Fermer</button>
      </div>

      {groups.length === 0 ? (
        <p className="stat-warning" style={{ padding: 16 }}>
          ⚠️ Aucun lieu de naissance renseigné dans l'arbre pour l'instant.
        </p>
      ) : (
        <div className="map-canvas-wrap" ref={wrapRef}>
          <svg
            className="map-svg"
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
              <rect x={0} y={0} width={MAP_W} height={MAP_H} fill="var(--map-ocean)" />
              {landPath ? (
                <path d={landPath} className="map-land" fillRule="evenodd" />
              ) : (
                <text x={MAP_W / 2} y={MAP_H / 2} textAnchor="middle" className="map-continent-label">
                  Chargement du fond de carte…
                </text>
              )}
              <line x1={0} y1={MAP_H / 2} x2={MAP_W} y2={MAP_H / 2} className="map-grid" />
              <line x1={MAP_W / 2} y1={0} x2={MAP_W / 2} y2={MAP_H} className="map-grid" />

              {showMigrations && migrationGenRange &&
                migrationEdges.map((e, i) => {
                  const from = projectEquirectangular(e.from.lat, e.from.lon, MAP_W, MAP_H);
                  const to = projectEquirectangular(e.to.lat, e.to.lon, MAP_W, MAP_H);
                  const color = generationColor(e.generation, migrationGenRange.min, migrationGenRange.max);
                  return (
                    <g key={`${e.childId}-${i}`}>
                      <line
                        x1={from.x} y1={from.y} x2={to.x} y2={to.y}
                        className="migration-line"
                        stroke={color}
                        vectorEffect="non-scaling-stroke"
                      />
                      <circle cx={to.x} cy={to.y} r={2.5 / view.scale} fill={color} />
                    </g>
                  );
                })}

              {foundGroups.map((g) => {
                const pt = geocoded.get(g.place)!;
                const p = projectEquirectangular(pt.lat, pt.lon, MAP_W, MAP_H);
                const r = radiusFor(g.personIds.length);
                const names = g.personIds
                  .map((id) => doc.persons[id])
                  .filter(Boolean)
                  .map((per) => `${per!.prénom} ${per!.nom}`.trim())
                  .join(", ");
                return (
                  <circle
                    key={g.place}
                    className="map-marker"
                    cx={p.x}
                    cy={p.y}
                    r={r / view.scale}
                    vectorEffect="non-scaling-stroke"
                    onClick={() => {
                      onFocus(g.personIds[0]);
                      onClose();
                    }}
                  >
                    <title>
                      {g.place} — {g.personIds.length} personne{g.personIds.length > 1 ? "s" : ""} : {names}
                    </title>
                  </circle>
                );
              })}
            </g>
          </svg>

          <div className="toolbar-group" style={{ position: "absolute", left: 12, bottom: 12 }}>
            <button className="btn" aria-label="Zoom arrière" onClick={() => zoomBy(0.8)}>−</button>
            <button className="btn" aria-label="Zoom avant" onClick={() => zoomBy(1.25)}>+</button>
          </div>

          {migrationGenRange && showMigrations && (
            <div className="map-legend">
              <span>Génération {migrationGenRange.min}</span>
              <span className="map-legend-gradient" />
              <span>Génération {migrationGenRange.max}</span>
            </div>
          )}

          <p className="map-attribution">
            Projection équirectangulaire — taille d'un point = nombre de personnes nées à cet endroit. Fond de carte :
            Natural Earth. Géolocalisation : © contributeurs OpenStreetMap (Nominatim).
          </p>

          {notFoundGroups.length > 0 && (
            <p className="stat-warning map-not-found">
              ⚠️ {notFoundGroups.length} lieu{notFoundGroups.length > 1 ? "x" : ""} n'ont pas pu être localisé
              {notFoundGroups.length > 1 ? "s" : ""} automatiquement : {notFoundGroups.map((g) => g.place).join(", ")}.
            </p>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
