import type { Person } from "../types/model";
import { parseYear } from "./dates";

export interface DuplicatePair {
  personA: Person;
  personB: Person;
  reason: string;
}

function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

/** Repère les personnes probablement identiques dans une liste (même
 * prénom + nom, à l'orthographe des accents/casse près, et naissance
 * connue à moins de 2 ans d'écart quand les deux sont renseignées) — un
 * usage typique : une même personne présente deux fois dans un fichier
 * GEDCOM importé (export dupliqué, fusion de branches en amont…). Ne fait
 * aucune fusion automatique : signale seulement, la décision reste
 * humaine. Regroupe d'abord par nom normalisé pour rester en O(n) plutôt
 * que O(n²) sur un gros fichier. */
export function findLikelyDuplicates(persons: Person[]): DuplicatePair[] {
  const byName = new Map<string, Person[]>();
  for (const p of persons) {
    const key = normalizeName(`${p.prénom} ${p.nom}`);
    if (!key) continue;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key)!.push(p);
  }

  const pairs: DuplicatePair[] = [];
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        const yearA = parseYear(a.dateNaissance);
        const yearB = parseYear(b.dateNaissance);
        if (yearA !== null && yearB !== null && Math.abs(yearA - yearB) > 2) continue;
        const reason =
          yearA !== null && yearB !== null
            ? `même nom, naissances proches (${yearA} / ${yearB})`
            : "même nom";
        pairs.push({ personA: a, personB: b, reason });
      }
    }
  }
  return pairs;
}
