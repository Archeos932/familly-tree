import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";
import "leaflet/dist/leaflet.css";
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
  return (
    <CircleMarker
      center={[group.lat, group.lon]}
      radius={radiusFor(group.personIds.length)}
      pathOptions={{ color, fillColor: color, fillOpacity: 0.55, weight: 1.5 }}
    >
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
    </CircleMarker>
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
      {birthMarkers.map((g) => (
        <PlaceMarker key={`b-${g.place}`} group={g} color={BIRTH_COLOR} kindLabel="Naissance" onSelectPerson={onSelectPerson} />
      ))}
      {deathMarkers.map((g) => (
        <PlaceMarker key={`d-${g.place}`} group={g} color={DEATH_COLOR} kindLabel="Décès" onSelectPerson={onSelectPerson} />
      ))}
    </MapContainer>
  );
}
