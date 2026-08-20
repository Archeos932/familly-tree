import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../Dialogs/Dialog";
import type { TreeDoc } from "../../store/treeStore";
import { groupByBirthPlace } from "../../utils/geoStats";
import { geocodePlaces, getCachedGeocode, type GeoPoint, type GeocodeProgress } from "../../utils/geocode";
import { geometryToSvgPath, projectEquirectangular } from "../../utils/mapProjection";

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
  onClose,
  onFocus,
}: {
  doc: TreeDoc;
  onClose: () => void;
  onFocus: (id: string) => void;
}) {
  const groups = useMemo(() => groupByBirthPlace(doc), [doc]);
  const landPath = useLandPath();
  const [geocoded, setGeocoded] = useState<Map<string, GeoPoint | null>>(new Map());
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<GeocodeProgress | null>(null);

  // Au montage : relit uniquement le cache local (aucune requête réseau),
  // pour afficher instantanément ce qui a déjà été géolocalisé lors d'une
  // session précédente.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = new Map<string, GeoPoint | null>();
      for (const g of groups) {
        const cached = await getCachedGeocode(g.place);
        if (cached !== undefined) map.set(g.place, cached);
      }
      if (!cancelled) setGeocoded(map);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const pendingPlaces = groups.map((g) => g.place).filter((place) => !geocoded.has(place));
  const foundGroups = groups.filter((g) => {
    const pt = geocoded.get(g.place);
    return pt !== undefined && pt !== null;
  });
  const notFoundGroups = groups.filter((g) => geocoded.get(g.place) === null);

  async function handleGeocode() {
    setLoading(true);
    try {
      const resolved = await geocodePlaces(pendingPlaces, setProgress);
      setGeocoded((prev) => {
        const next = new Map(prev);
        for (const [place, point] of resolved) next.set(place, point);
        return next;
      });
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }

  return (
    <Dialog title="Carte des lieux de naissance" onClose={onClose} wide>
      {groups.length === 0 ? (
        <p className="stat-warning">
          ⚠️ Aucun lieu de naissance renseigné dans l'arbre pour l'instant.
        </p>
      ) : (
        <>
          {pendingPlaces.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button className="btn" disabled={loading} onClick={handleGeocode}>
                📍 Localiser {pendingPlaces.length} lieu{pendingPlaces.length > 1 ? "x" : ""}
              </button>
              {loading && progress && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {progress.done} / {progress.total}{progress.currentPlace ? ` — ${progress.currentPlace}` : ""}
                </span>
              )}
            </div>
          )}

          <svg
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            style={{ width: "100%", height: "auto", background: "var(--map-ocean)", borderRadius: 8 }}
          >
            {landPath ? (
              <path d={landPath} className="map-land" fillRule="evenodd" />
            ) : (
              <text x={MAP_W / 2} y={MAP_H / 2} textAnchor="middle" className="map-continent-label">
                Chargement du fond de carte…
              </text>
            )}
            {/* équateur et méridien de Greenwich, pour l'orientation */}
            <line x1={0} y1={MAP_H / 2} x2={MAP_W} y2={MAP_H / 2} className="map-grid" />
            <line x1={MAP_W / 2} y1={0} x2={MAP_W / 2} y2={MAP_H} className="map-grid" />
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
                  r={r}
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
          </svg>

          <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
            Projection équirectangulaire — la taille d'un point reflète le nombre de personnes nées à cet endroit.
            Fond de carte : Natural Earth. Géolocalisation : © contributeurs OpenStreetMap (Nominatim).
          </p>

          {notFoundGroups.length > 0 && (
            <p className="stat-warning">
              ⚠️ {notFoundGroups.length} lieu{notFoundGroups.length > 1 ? "x" : ""} n'ont pas pu être localisé
              {notFoundGroups.length > 1 ? "s" : ""} automatiquement : {notFoundGroups.map((g) => g.place).join(", ")}.
              Vérifiez l'orthographe ou précisez le lieu (ex. ajouter le pays).
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
