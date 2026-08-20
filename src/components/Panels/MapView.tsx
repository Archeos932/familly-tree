import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../Dialogs/Dialog";
import type { TreeDoc } from "../../store/treeStore";
import { groupByBirthPlace } from "../../utils/geoStats";
import { geocodePlaces, getCachedGeocode, type GeoPoint, type GeocodeProgress } from "../../utils/geocode";
import { projectEquirectangular } from "../../utils/mapProjection";

const MAP_W = 720;
const MAP_H = 360;

/** Repères de continents purement indicatifs (centre approximatif, pas de
 * tracé de côtes — on n'embarque aucune donnée cartographique précise,
 * juste de quoi s'orienter sur la grille). */
const CONTINENT_LABELS: { name: string; lat: number; lon: number }[] = [
  { name: "Amérique du Nord", lat: 45, lon: -100 },
  { name: "Amérique du Sud", lat: -15, lon: -60 },
  { name: "Europe", lat: 50, lon: 15 },
  { name: "Afrique", lat: 2, lon: 20 },
  { name: "Asie", lat: 45, lon: 90 },
  { name: "Océanie", lat: -25, lon: 135 },
];

function radiusFor(count: number): number {
  return Math.min(18, 4 + Math.sqrt(count) * 3);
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
            style={{ width: "100%", height: "auto", background: "var(--surface-2)", borderRadius: 8 }}
          >
            {/* graticule : méridiens/parallèles tous les 30°, équateur et
                méridien de Greenwich légèrement plus marqués */}
            {Array.from({ length: 13 }, (_, i) => i * 30 - 180).map((lon) => {
              const x = projectEquirectangular(0, lon, MAP_W, MAP_H).x;
              return (
                <line
                  key={`lon${lon}`}
                  x1={x} y1={0} x2={x} y2={MAP_H}
                  className={lon === 0 ? "map-grid map-grid-major" : "map-grid"}
                />
              );
            })}
            {Array.from({ length: 7 }, (_, i) => i * 30 - 90).map((lat) => {
              const y = projectEquirectangular(lat, 0, MAP_W, MAP_H).y;
              return (
                <line
                  key={`lat${lat}`}
                  x1={0} y1={y} x2={MAP_W} y2={y}
                  className={lat === 0 ? "map-grid map-grid-major" : "map-grid"}
                />
              );
            })}
            {CONTINENT_LABELS.map((c) => {
              const p = projectEquirectangular(c.lat, c.lon, MAP_W, MAP_H);
              return (
                <text key={c.name} x={p.x} y={p.y} className="map-continent-label" textAnchor="middle">
                  {c.name}
                </text>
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
            Projection équirectangulaire schématique (pas de tracé précis des côtes) — la taille d'un point reflète le
            nombre de personnes nées à cet endroit. Géolocalisation : © contributeurs OpenStreetMap (Nominatim).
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
