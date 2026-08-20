export interface ProjectedPoint {
  x: number;
  y: number;
}

/** Projection équirectangulaire (la plus simple qui soit : longitude et
 * latitude mises à l'échelle linéairement) — pas de déformation savante,
 * mais ne nécessite aucune donnée cartographique embarquée et reste exacte
 * pour repérer des positions relatives. `width`/`height` doivent respecter
 * un ratio 2:1 pour ne pas déformer les distances est-ouest / nord-sud. */
export function projectEquirectangular(
  lat: number,
  lon: number,
  width: number,
  height: number
): ProjectedPoint {
  const x = ((lon + 180) / 360) * width;
  const y = ((90 - lat) / 180) * height;
  return { x, y };
}

/** Un "ring" GeoJSON : liste de positions [lon, lat] fermée (premier et
 * dernier point identiques). */
type Ring = [number, number][];

function ringToPathData(ring: Ring, width: number, height: number): string {
  return (
    ring
      .map(([lon, lat], i) => {
        const { x, y } = projectEquirectangular(lat, lon, width, height);
        return `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join(" ") + " Z"
  );
}

/** Convertit une géométrie GeoJSON Polygon/MultiPolygon en attribut `d` de
 * `<path>` SVG, via la projection équirectangulaire ci-dessus. À utiliser
 * avec `fill-rule="evenodd"` sur le `<path>` pour que les anneaux
 * intérieurs (lacs, mers intérieures) se découpent correctement en trous. */
export function geometryToSvgPath(
  geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] },
  width: number,
  height: number
): string {
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map((ring) => ringToPathData(ring, width, height)).join(" ");
  }
  return geometry.coordinates
    .flatMap((polygon) => polygon.map((ring) => ringToPathData(ring, width, height)))
    .join(" ");
}
