import type { TreeDoc } from "../store/treeStore";
import type { Person, Union } from "../types/model";

export interface FamilySheetUnion {
  union: Union;
  /** `null` si l'union est "parent unique" (un seul partenaire connu). */
  spouse: Person | null;
  children: Person[];
}

export interface FamilySheet {
  person: Person;
  /** 0 à 2 parents, dans l'ordre déclaré de leur union. */
  parents: Person[];
  unions: FamilySheetUnion[];
}

/** Rassemble tout ce qu'il faut pour une fiche familiale imprimable centrée
 * sur une personne : ses parents, chacune de ses unions avec le/la
 * conjoint·e et les enfants qui en sont issus. Pure — ne dépend d'aucun
 * rendu, testable indépendamment de l'impression. `null` si la personne
 * n'existe pas dans le document. */
export function buildFamilySheet(doc: Pick<TreeDoc, "persons" | "unions">, personId: string): FamilySheet | null {
  const person = doc.persons[personId];
  if (!person) return null;

  const parents: Person[] = [];
  if (person.unionParentale) {
    const parentUnion = doc.unions[person.unionParentale];
    if (parentUnion) {
      for (const pid of parentUnion.partenaires) {
        const parent = doc.persons[pid];
        if (parent) parents.push(parent);
      }
    }
  }

  const unions: FamilySheetUnion[] = person.unions
    .map((uid) => doc.unions[uid])
    .filter((u): u is Union => !!u)
    .map((union) => {
      const spouseId = union.partenaires.find((pid) => pid !== personId);
      const spouse = spouseId ? (doc.persons[spouseId] ?? null) : null;
      const children = union.enfants
        .map((e) => doc.persons[e.personId])
        .filter((p): p is Person => !!p)
        .sort((a, b) => (a.dateNaissance ?? "").localeCompare(b.dateNaissance ?? ""));
      return { union, spouse, children };
    });

  return { person, parents, unions };
}
