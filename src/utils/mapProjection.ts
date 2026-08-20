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
