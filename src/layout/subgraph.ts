import type { Person, Union } from "../types/model";
import type { TreeDoc } from "../store/treeStore";
import type { TreeGraph } from "./types";

function projectGraph(doc: TreeDoc, personIds: Set<string>, unionIds: Set<string>): TreeGraph {
  const persons: Person[] = [];
  for (const id of personIds) {
    const p = doc.persons[id];
    if (!p) continue;
    persons.push({
      ...p,
      unions: p.unions.filter((u) => unionIds.has(u)),
      unionParentale:
        p.unionParentale && unionIds.has(p.unionParentale)
          ? p.unionParentale
          : undefined,
    });
  }
  const unions: Union[] = [];
  for (const id of unionIds) {
    const u = doc.unions[id];
    if (!u) continue;
    unions.push({
      ...u,
      partenaires: u.partenaires.filter((p) => personIds.has(p)),
      enfants: u.enfants.filter((e) => personIds.has(e.personId)),
    });
  }
  return { persons, unions };
}

export function buildFullGraph(doc: TreeDoc): TreeGraph {
  return { persons: Object.values(doc.persons), unions: Object.values(doc.unions) };
}

/**
 * Vue ascendance : la lignée directe (parents, grands-parents, …) ET, à
 * chaque génération, la fratrie de la personne qui s'y trouve (les autres
 * enfants de la même union parentale — oncles/tantes, grands-oncles/
 * grands-tantes…). On ne remonte pas plus haut à partir des frères/sœurs
 * eux-mêmes : ils ont déjà les mêmes parents, ajoutés séparément.
 */
export function buildAscendanceGraph(doc: TreeDoc, focalId: string): TreeGraph {
  const personIds = new Set<string>();
  const unionIds = new Set<string>();
  const queue = [focalId];
  while (queue.length > 0) {
    const pid = queue.shift()!;
    if (personIds.has(pid)) continue;
    if (!doc.persons[pid]) continue;
    personIds.add(pid);
    const person = doc.persons[pid];
    if (person.unionParentale && doc.unions[person.unionParentale]) {
      const parentUnion = doc.unions[person.unionParentale];
      unionIds.add(person.unionParentale);
      for (const partnerId of parentUnion.partenaires) {
        if (!personIds.has(partnerId)) queue.push(partnerId);
      }
      // fratrie de `pid` à cette génération : simples feuilles, on ne
      // relance pas la remontée depuis elles.
      for (const e of parentUnion.enfants) personIds.add(e.personId);
    }
  }
  return projectGraph(doc, personIds, unionIds);
}

/**
 * Vue descendance : la personne focale, ses conjoint·e·s et toute sa
 * descendance (la fratrie de chaque descendant est déjà incluse de fait,
 * puisqu'une union liste TOUS ses enfants). En plus, on ajoute la fratrie
 * de la personne focale elle-même — avec l'union parentale et les parents
 * qui la portent, sinon les frères/sœurs apparaîtraient sans lien visible.
 * On ne remonte pas au-delà de ce seul niveau (pas de grands-parents).
 */
export function buildDescendanceGraph(doc: TreeDoc, focalId: string): TreeGraph {
  const personIds = new Set<string>();
  const unionIds = new Set<string>();
  const queue = [focalId];
  while (queue.length > 0) {
    const pid = queue.shift()!;
    if (personIds.has(pid)) continue;
    if (!doc.persons[pid]) continue;
    personIds.add(pid);
    const person = doc.persons[pid];
    for (const uid of person.unions) {
      const union = doc.unions[uid];
      if (!union) continue;
      unionIds.add(uid);
      for (const partnerId of union.partenaires) {
        if (!personIds.has(partnerId)) queue.push(partnerId);
      }
      for (const e of union.enfants) {
        if (!personIds.has(e.personId)) queue.push(e.personId);
      }
    }
  }

  const focal = doc.persons[focalId];
  if (focal?.unionParentale && doc.unions[focal.unionParentale]) {
    const parentUnion = doc.unions[focal.unionParentale];
    unionIds.add(focal.unionParentale);
    for (const partnerId of parentUnion.partenaires) personIds.add(partnerId);
    for (const e of parentUnion.enfants) personIds.add(e.personId);
  }

  return projectGraph(doc, personIds, unionIds);
}
