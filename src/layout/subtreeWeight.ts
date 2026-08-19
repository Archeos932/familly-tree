import type { TreeGraph } from "./types";

export interface SubtreeWeights {
  /** nombre total de personnes dans la descendance d'une personne (elle
   * incluse), toutes unions confondues. */
  personWeight: Map<string, number>;
  /** nombre total de personnes dans la descendance issue d'une union. */
  unionWeight: Map<string, number>;
}

/**
 * Calcule le "poids" (nombre de descendants) de chaque personne/union, pour
 * que le moteur de coordonnées (passe 3) puisse réserver davantage
 * d'espace horizontal autour des branches les plus lourdes plutôt que
 * d'espacer tout le monde de façon uniforme — une branche avec 40
 * descendants ne doit pas être comprimée contre une branche voisine sans
 * enfant.
 *
 * Les arêtes coupées lors de la passe 1 (mariages consanguins fermant un
 * cycle) sont ignorées ici aussi, pour les mêmes raisons de terminaison :
 * sans ça, une descente enfant -> union -> même personne en amont
 * boucler ait indéfiniment.
 */
export function computeSubtreeWeights(
  graph: TreeGraph,
  cutBackEdges: { unionId: string; childId: string }[]
): SubtreeWeights {
  const cutSet = new Set(cutBackEdges.map((e) => e.unionId + "::" + e.childId));
  const unionsById = new Map(graph.unions.map((u) => [u.id, u]));

  // Ne jamais se fier au champ dénormalisé Person.unions (comme le reste du
  // moteur de layout) : on reconstruit ici la liste des unions de chaque
  // personne directement depuis Union.partenaires, seule source de vérité.
  const unionsOfPerson = new Map<string, string[]>();
  for (const u of graph.unions) {
    for (const partnerId of u.partenaires) {
      if (!unionsOfPerson.has(partnerId)) unionsOfPerson.set(partnerId, []);
      unionsOfPerson.get(partnerId)!.push(u.id);
    }
  }

  const personWeight = new Map<string, number>();
  const unionWeight = new Map<string, number>();

  function weightOfPerson(id: string): number {
    const cached = personWeight.get(id);
    if (cached !== undefined) return cached;
    personWeight.set(id, 1); // valeur provisoire, anti-cycle
    let total = 1;
    for (const unionId of unionsOfPerson.get(id) ?? []) total += weightOfUnion(unionId);
    personWeight.set(id, total);
    return total;
  }

  function weightOfUnion(id: string): number {
    const cached = unionWeight.get(id);
    if (cached !== undefined) return cached;
    unionWeight.set(id, 0); // valeur provisoire, anti-cycle
    let total = 0;
    const union = unionsById.get(id);
    if (union) {
      for (const e of union.enfants) {
        if (cutSet.has(id + "::" + e.personId)) continue;
        total += weightOfPerson(e.personId);
      }
    }
    unionWeight.set(id, total);
    return total;
  }

  for (const p of graph.persons) weightOfPerson(p.id);
  for (const u of graph.unions) weightOfUnion(u.id);

  return { personWeight, unionWeight };
}
