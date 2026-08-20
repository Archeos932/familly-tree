import type { TreeDoc } from "../store/treeStore";

export interface PlaceGroup {
  place: string;
  personIds: string[];
}

/** Groupe des personnes par une des deux valeurs de lieu du modèle
 * (naissance ou décès), telles qu'elles ont été saisies — pas de
 * normalisation orthographique : "Paris" et "paris" formeraient deux
 * groupes distincts. Ignore les personnes sans lieu renseigné pour ce
 * champ. */
function groupByPlace(
  doc: Pick<TreeDoc, "persons">,
  field: "lieuNaissance" | "lieuDécès"
): PlaceGroup[] {
  const map = new Map<string, string[]>();
  for (const p of Object.values(doc.persons)) {
    const place = p[field]?.trim();
    if (!place) continue;
    if (!map.has(place)) map.set(place, []);
    map.get(place)!.push(p.id);
  }
  return [...map.entries()]
    .map(([place, personIds]) => ({ place, personIds }))
    .sort((a, b) => b.personIds.length - a.personIds.length || a.place.localeCompare(b.place));
}

/** Regroupe les personnes par lieu de naissance connu. */
export function groupByBirthPlace(doc: Pick<TreeDoc, "persons">): PlaceGroup[] {
  return groupByPlace(doc, "lieuNaissance");
}

/** Regroupe les personnes par lieu de décès connu. */
export function groupByDeathPlace(doc: Pick<TreeDoc, "persons">): PlaceGroup[] {
  return groupByPlace(doc, "lieuDécès");
}

export interface MigrationEdge {
  childId: string;
  fromPlace: string;
  toPlace: string;
  from: { lat: number; lon: number };
  to: { lat: number; lon: number };
  /** génération de l'enfant (destination), pour la coloration par époque. */
  generation: number;
}

/** Reconstruit les "trajets" parent -> enfant entre deux lieux de naissance
 * géolocalisés différents (une naissance au même endroit que ses parents
 * n'est pas une migration). Un enfant dont les deux parents sont nés
 * ailleurs produit deux trajets distincts. `personGenerations` (optionnel)
 * sert uniquement à colorer les trajets par génération dans l'UI. */
export function buildMigrationEdges(
  doc: Pick<TreeDoc, "persons" | "unions">,
  geocoded: Map<string, { lat: number; lon: number } | null | undefined>,
  personGenerations?: Map<string, number>
): MigrationEdge[] {
  const edges: MigrationEdge[] = [];
  for (const child of Object.values(doc.persons)) {
    const childPlace = child.lieuNaissance?.trim();
    if (!child.unionParentale || !childPlace) continue;
    const childPoint = geocoded.get(childPlace);
    if (!childPoint) continue;
    const union = doc.unions[child.unionParentale];
    if (!union) continue;
    for (const parentId of union.partenaires) {
      const parent = doc.persons[parentId];
      const parentPlace = parent?.lieuNaissance?.trim();
      if (!parentPlace || parentPlace === childPlace) continue;
      const parentPoint = geocoded.get(parentPlace);
      if (!parentPoint) continue;
      edges.push({
        childId: child.id,
        fromPlace: parentPlace,
        toPlace: childPlace,
        from: parentPoint,
        to: childPoint,
        generation: personGenerations?.get(child.id) ?? 0,
      });
    }
  }
  return edges;
}

/** Reconstruit le "trajet de vie" naissance -> décès de chaque personne dont
 * les deux lieux sont connus, géolocalisés et différents — complète les
 * trajets intergénérationnels (`buildMigrationEdges`) en montrant où les
 * gens sont morts, pas seulement où sont né·e·s leurs enfants. */
export function buildLifePaths(
  doc: Pick<TreeDoc, "persons">,
  geocoded: Map<string, { lat: number; lon: number } | null | undefined>,
  personGenerations?: Map<string, number>
): MigrationEdge[] {
  const edges: MigrationEdge[] = [];
  for (const person of Object.values(doc.persons)) {
    const birthPlace = person.lieuNaissance?.trim();
    const deathPlace = person.lieuDécès?.trim();
    if (!birthPlace || !deathPlace || birthPlace === deathPlace) continue;
    const birthPoint = geocoded.get(birthPlace);
    const deathPoint = geocoded.get(deathPlace);
    if (!birthPoint || !deathPoint) continue;
    edges.push({
      childId: person.id,
      fromPlace: birthPlace,
      toPlace: deathPlace,
      from: birthPoint,
      to: deathPoint,
      generation: personGenerations?.get(person.id) ?? 0,
    });
  }
  return edges;
}

/** Convertit les générations "structurelles" du moteur de layout (0 =
 * ancêtre connu le plus haut, augmente en descendant) en générations
 * "généalogiques" (0 = la rangée la plus basse de l'arbre — les personnes
 * les plus récentes —, +1 à chaque cran en remontant vers les ancêtres) :
 * plus intuitif pour lire une carte de migrations ("G0" = aujourd'hui,
 * "G3" = arrière-grands-parents), et indépendant de la profondeur de
 * documentation propre à chaque branche. */
export function toAncestorGenerations(
  personGeneration: Map<string, number>,
  generationCount: number
): Map<string, number> {
  const maxGen = generationCount - 1;
  const result = new Map<string, number>();
  for (const [id, gen] of personGeneration) result.set(id, maxGen - gen);
  return result;
}

export interface WeightedGeoPoint {
  lat: number;
  lon: number;
  weight: number;
}

export interface LatLonBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/** Calcule une zone (lat/lon) centrée sur le "gros" du nuage de points,
 * pondérée par effectif — plutôt que le simple rectangle englobant de tous
 * les points, qui serait dilué par un unique ancêtre très éloigné (ex :
 * 50 personnes nées en France + 1 en Argentine ne doivent pas "diluer" le
 * cadrage initial jusqu'à englober l'Atlantique). Écart-type pondéré,
 * fenêtre à ±1,5 σ, avec une taille minimale pour éviter un cadrage
 * dégénéré sur un point (ou cluster) unique. */
export function computeClusterBounds(points: WeightedGeoPoint[]): LatLonBounds | null {
  if (points.length === 0) return null;
  const totalWeight = points.reduce((a, p) => a + p.weight, 0) || points.length;
  const meanLat = points.reduce((a, p) => a + p.lat * p.weight, 0) / totalWeight;
  const meanLon = points.reduce((a, p) => a + p.lon * p.weight, 0) / totalWeight;
  const varLat = points.reduce((a, p) => a + p.weight * (p.lat - meanLat) ** 2, 0) / totalWeight;
  const varLon = points.reduce((a, p) => a + p.weight * (p.lon - meanLon) ** 2, 0) / totalWeight;

  const SIGMA_MULT = 1.5;
  const MIN_SPAN_DEG = 4;
  const spanLat = Math.max(Math.sqrt(varLat) * SIGMA_MULT * 2, MIN_SPAN_DEG);
  const spanLon = Math.max(Math.sqrt(varLon) * SIGMA_MULT * 2, MIN_SPAN_DEG);

  return {
    minLat: Math.max(-90, meanLat - spanLat / 2),
    maxLat: Math.min(90, meanLat + spanLat / 2),
    minLon: Math.max(-180, meanLon - spanLon / 2),
    maxLon: Math.min(180, meanLon + spanLon / 2),
  };
}

/** Couleur (HSL) d'une génération le long d'un dégradé rouge/orange
 * (récent) -> bleu (ancien), pour visualiser les migrations par époque.
 * Suppose la convention "généalogique" (0 = la plus récente, cf.
 * `toAncestorGenerations`) : les petits numéros sont donc chauds (proches
 * d'aujourd'hui), les grands numéros froids (ancêtres lointain·e·s). */
export function generationColor(generation: number, minGen: number, maxGen: number): string {
  const t = maxGen > minGen ? (generation - minGen) / (maxGen - minGen) : 0.5;
  const hue = 20 + t * 200;
  return `hsl(${hue} 70% 50%)`;
}

/** Rayon (px) d'un marqueur de carte selon l'effectif du groupe qu'il
 * représente — croissance en racine carrée pour ne pas laisser un lieu très
 * peuplé écraser visuellement les autres. */
export function radiusFor(count: number): number {
  return Math.min(18, 4 + Math.sqrt(count) * 3);
}
