import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { LatLngBoundsExpression } from "leaflet";
import type { TreeDoc } from "../../store/treeStore";
import type { LayoutResult } from "../../layout/types";
import {
  buildMigrationEdges,
  computeClusterBounds,
  generationColor,
  groupByBirthPlace,
  groupByDeathPlace,
} from "../../utils/geoStats";
import { geocodePlaces, getCachedGeocode, type GeoPoint, type GeocodeProgress } from "../../utils/geocode";
import type { MapMarkerGroup, MapMigrationEdge } from "./LeafletMapCanvas";

// Leaflet manipule `window`/`document` au chargement du module : on ne
// l'importe qu'à l'ouverture de ce panneau (jamais au chargement initial de
// l'application), via lazy() + Suspense.
const LeafletMapCanvas = lazy(() => import("./LeafletMapCanvas"));

function toMarkerGroups(
  groups: { place: string; personIds: string[] }[],
  geocoded: Map<string, GeoPoint | null>,
  doc: TreeDoc
): MapMarkerGroup[] {
  return groups.flatMap((g) => {
    const pt = geocoded.get(g.place);
    if (!pt) return [];
    const names = g.personIds
      .map((id) => doc.persons[id])
      .filter(Boolean)
      .map((p) => `${p!.prénom} ${p!.nom}`.trim())
      .join(", ");
    return [{ place: g.place, lat: pt.lat, lon: pt.lon, personIds: g.personIds, names }];
  });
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
  const birthGroups = useMemo(() => groupByBirthPlace(doc), [doc]);
  const deathGroups = useMemo(() => groupByDeathPlace(doc), [doc]);
  const allPlaces = useMemo(() => {
    const set = new Set<string>();
    for (const g of birthGroups) set.add(g.place);
    for (const g of deathGroups) set.add(g.place);
    return [...set];
  }, [birthGroups, deathGroups]);

  const [geocoded, setGeocoded] = useState<Map<string, GeoPoint | null>>(new Map());
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<GeocodeProgress | null>(null);
  const [showBirths, setShowBirths] = useState(true);
  const [showDeaths, setShowDeaths] = useState(true);
  const [showMigrations, setShowMigrations] = useState(true);
  const [fitToken, setFitToken] = useState(0);

  const personGenerations = useMemo(() => {
    const map = new Map<string, number>();
    if (layout) for (const n of layout.nodes) if (n.kind === "person") map.set(n.id, n.generation);
    return map;
  }, [layout]);

  // Au montage : relit uniquement le cache local (aucune requête réseau)
  // pour afficher instantanément ce qui a déjà été géolocalisé lors d'une
  // session précédente.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = new Map<string, GeoPoint | null>();
      for (const place of allPlaces) {
        const cached = await getCachedGeocode(place);
        if (cached !== undefined) map.set(place, cached);
      }
      if (!cancelled) {
        setGeocoded(map);
        setFitToken((t) => t + 1);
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

  const pendingPlaces = allPlaces.filter((place) => !geocoded.has(place));
  const notFoundPlaces = allPlaces.filter((place) => geocoded.get(place) === null);

  const birthMarkers = useMemo(() => toMarkerGroups(birthGroups, geocoded, doc), [birthGroups, geocoded, doc]);
  const deathMarkers = useMemo(() => toMarkerGroups(deathGroups, geocoded, doc), [deathGroups, geocoded, doc]);

  const migrationEdgesRaw = useMemo(
    () => buildMigrationEdges(doc, geocoded, personGenerations),
    [doc, geocoded, personGenerations]
  );
  const migrationGenRange = useMemo(() => {
    if (migrationEdgesRaw.length === 0) return null;
    const gens = migrationEdgesRaw.map((e) => e.generation);
    return { min: Math.min(...gens), max: Math.max(...gens) };
  }, [migrationEdgesRaw]);
  const migrationEdges: MapMigrationEdge[] = useMemo(() => {
    if (!showMigrations || !migrationGenRange) return [];
    return migrationEdgesRaw.map((e, i) => ({
      key: `${e.childId}-${i}`,
      from: [e.from.lat, e.from.lon],
      to: [e.to.lat, e.to.lon],
      color: generationColor(e.generation, migrationGenRange.min, migrationGenRange.max),
    }));
  }, [migrationEdgesRaw, migrationGenRange, showMigrations]);

  const initialBounds: LatLngBoundsExpression | null = useMemo(() => {
    const points = [
      ...(showBirths ? birthMarkers : []),
      ...(showDeaths ? deathMarkers : []),
    ].map((g) => ({ lat: g.lat, lon: g.lon, weight: g.personIds.length }));
    const bounds = computeClusterBounds(points);
    if (!bounds) return null;
    return [
      [bounds.minLat, bounds.minLon],
      [bounds.maxLat, bounds.maxLon],
    ];
  }, [birthMarkers, deathMarkers, showBirths, showDeaths]);

  async function handleGeocode() {
    setLoading(true);
    try {
      const resolved = await geocodePlaces(pendingPlaces, setProgress);
      const next = new Map(geocoded);
      for (const [place, point] of resolved) next.set(place, point);
      setGeocoded(next);
      setFitToken((t) => t + 1);
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }

  function handleSelectPerson(id: string) {
    onFocus(id);
    onClose();
  }

  return createPortal(
    <div className="map-fullscreen">
      <div className="map-toolbar">
        <strong style={{ fontSize: 14 }}>🗺 Carte des lieux</strong>
        {allPlaces.length > 0 && pendingPlaces.length > 0 && (
          <button className="btn" disabled={loading} onClick={handleGeocode}>
            📍 Localiser {pendingPlaces.length} lieu{pendingPlaces.length > 1 ? "x" : ""}
          </button>
        )}
        {loading && progress && (
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {progress.done} / {progress.total}{progress.currentPlace ? ` — ${progress.currentPlace}` : ""}
          </span>
        )}
        {birthMarkers.length > 0 && (
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
            <input type="checkbox" checked={showBirths} onChange={(e) => setShowBirths(e.target.checked)} />
            Naissances ({birthMarkers.length})
          </label>
        )}
        {deathMarkers.length > 0 && (
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
            <input type="checkbox" checked={showDeaths} onChange={(e) => setShowDeaths(e.target.checked)} />
            Décès ({deathMarkers.length})
          </label>
        )}
        {migrationEdgesRaw.length > 0 && (
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 4 }}>
            <input type="checkbox" checked={showMigrations} onChange={(e) => setShowMigrations(e.target.checked)} />
            Migrations ({migrationEdgesRaw.length})
          </label>
        )}
        <button className="btn" onClick={() => setFitToken((t) => t + 1)} title="Recentrer sur les données">
          🎯 Centrer
        </button>
        <div className="toolbar-spacer" />
        <button className="btn" onClick={onClose} aria-label="Fermer la carte">✕ Fermer</button>
      </div>

      {allPlaces.length === 0 ? (
        <p className="stat-warning" style={{ padding: 16 }}>
          ⚠️ Aucun lieu de naissance ou de décès renseigné dans l'arbre pour l'instant.
        </p>
      ) : (
        <div className="map-canvas-wrap">
          <Suspense
            fallback={
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
                Chargement de la carte…
              </div>
            }
          >
            <LeafletMapCanvas
              birthMarkers={showBirths ? birthMarkers : []}
              deathMarkers={showDeaths ? deathMarkers : []}
              migrationEdges={migrationEdges}
              initialBounds={initialBounds}
              fitToken={fitToken}
              onSelectPerson={handleSelectPerson}
            />
          </Suspense>

          {migrationGenRange && showMigrations && migrationEdges.length > 0 && (
            <div className="map-legend">
              <span>Génération {migrationGenRange.min}</span>
              <span className="map-legend-gradient" />
              <span>Génération {migrationGenRange.max}</span>
            </div>
          )}

          {notFoundPlaces.length > 0 && (
            <p className="stat-warning map-not-found">
              ⚠️ {notFoundPlaces.length} lieu{notFoundPlaces.length > 1 ? "x" : ""} n'ont pas pu être localisé
              {notFoundPlaces.length > 1 ? "s" : ""} automatiquement : {notFoundPlaces.join(", ")}.
            </p>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
