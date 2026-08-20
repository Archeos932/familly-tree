import type { TreeDoc } from "../store/treeStore";

export interface BirthPlaceGroup {
  place: string;
  personIds: string[];
}

/** Regroupe les personnes par lieu de naissance connu (`lieuNaissance`),
 * telles qu'elles ont été saisies — pas de normalisation orthographique :
 * "Paris" et "paris" formeraient deux groupes distincts. Ignore les
 * personnes sans lieu renseigné. */
export function groupByBirthPlace(doc: Pick<TreeDoc, "persons">): BirthPlaceGroup[] {
  const map = new Map<string, string[]>();
  for (const p of Object.values(doc.persons)) {
    const place = p.lieuNaissance?.trim();
    if (!place) continue;
    if (!map.has(place)) map.set(place, []);
    map.get(place)!.push(p.id);
  }
  return [...map.entries()]
    .map(([place, personIds]) => ({ place, personIds }))
    .sort((a, b) => b.personIds.length - a.personIds.length || a.place.localeCompare(b.place));
}
