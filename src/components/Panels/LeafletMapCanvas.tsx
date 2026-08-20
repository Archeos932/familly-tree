import { useEffect, useMemo } from "react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import L from "leaflet";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { radiusFor } from "../../utils/geoStats";

export interface MapMarkerGroup {
  place: string;
  lat: number;
  lon: number;
  personIds: string[];
  names: string;
}

export interface MapMigrationEdge {
  key: string;
  from: LatLngTuple;
  to: LatLngTuple;
  color: string;
  /** trajet de vie (naissance -> décès d'une même personne), tracé en
   * pointillés pour le distinguer des migrations parent -> enfant (trait
   * plein). */
  dashed?: boolean;
}

const BIRTH_COLOR = "#3a5a9c";
const DEATH_COLOR = "#8a1f1f";

/** Ré-applique `map.fitBounds` chaque fois que `token` change (bornes déjà
 * connues à l'avance) — composant "sans rendu" requis par react-leaflet
 * pour piloter la carte depuis l'extérieur via son instance interne. */
function FitBounds({ bounds, token }: { bounds: LatLngBoundsExpression | null; token: number }) {
  const map = useMap();
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [40, 40] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  return null;
}

/** `leaflet.markercluster` (utilisé par <MarkerClusterGroup>) attend des
 * instances de `L.Marker` — un `L.CircleMarker` (qui hérite de `L.Path`,
 * pas de `L.Marker`) casserait le regroupement. On simule donc le même
 * rendu (pastille colorée, rayon selon l'effectif) via une icône `divIcon`
 * plutôt qu'un vrai `CircleMarker`. */
function placeDivIcon(color: string, count: number): L.DivIcon {
  const size = radiusFor(count) * 2;
  return L.divIcon({
    className: "map-place-marker",
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:50%;background:${color};opacity:0.65;border:1.5px solid ${color};"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function PlaceMarker({
  group,
  color,
  kindLabel,
  onSelectPerson,
}: {
  group: MapMarkerGroup;
  color: string;
  kindLabel: string;
  onSelectPerson: (id: string) => void;
}) {
  const icon = useMemo(() => placeDivIcon(color, group.personIds.length), [color, group.personIds.length]);
  return (
    <Marker position={[group.lat, group.lon]} icon={icon}>
      <Popup>
        <strong>{group.place}</strong>
        <br />
        {kindLabel} — {group.personIds.length} personne{group.personIds.length > 1 ? "s" : ""}
        <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 2 }}>
          {group.personIds.map((id, i) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPerson(id)}
              style={{ textAlign: "left", cursor: "pointer" }}
            >
              {group.names.split(", ")[i] ?? "?"}
            </button>
          ))}
        </div>
      </Popup>
    </Marker>
  );
}

export default function LeafletMapCanvas({
  birthMarkers,
  deathMarkers,
  migrationEdges,
  initialBounds,
  fitToken,
  onSelectPerson,
}: {
  birthMarkers: MapMarkerGroup[];
  deathMarkers: MapMarkerGroup[];
  migrationEdges: MapMigrationEdge[];
  initialBounds: LatLngBoundsExpression | null;
  fitToken: number;
  onSelectPerson: (id: string) => void;
}) {
  return (
    <MapContainer center={[46.6, 2.2]} zoom={5} style={{ height: "100%", width: "100%" }} worldCopyJump>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds bounds={initialBounds} token={fitToken} />
      {migrationEdges.map((e) => (
        <Polyline
          key={e.key}
          positions={[e.from, e.to]}
          pathOptions={{
            color: e.color,
            weight: e.dashed ? 2 : 2.4,
            opacity: e.dashed ? 0.5 : 0.65,
            dashArray: e.dashed ? "2 8" : undefined,
          }}
        />
      ))}
      <MarkerClusterGroup chunkedLoading showCoverageOnHover={false} maxClusterRadius={50}>
        {birthMarkers.map((g) => (
          <PlaceMarker key={`b-${g.place}`} group={g} color={BIRTH_COLOR} kindLabel="Naissance" onSelectPerson={onSelectPerson} />
        ))}
      </MarkerClusterGroup>
      <MarkerClusterGroup chunkedLoading showCoverageOnHover={false} maxClusterRadius={50}>
        {deathMarkers.map((g) => (
          <PlaceMarker key={`d-${g.place}`} group={g} color={DEATH_COLOR} kindLabel="Décès" onSelectPerson={onSelectPerson} />
        ))}
      </MarkerClusterGroup>
    </MapContainer>
  );
}
