import type { Person } from "../types/model";
import { ageInYears, parseYear } from "./dates";
import { normalizeForComparison } from "./text";

export interface FamilyOverview {
  /** Orthographe la plus fréquente du nom de famille dans ce groupe. */
  displayName: string;
  personCount: number;
  livingCount: number;
  deceasedCount: number;
  /** Étendue des années de naissance connues du groupe — combien de temps
   * ce nom de famille est représenté dans l'arbre. `null` si aucune date
   * de naissance n'est connue pour ce groupe. */
  birthYearSpan: { min: number; max: number } | null;
  averageLifespan: number | null;
  lifespanSampleSize: number;
  /** Ids triés par année de naissance connue croissante (les personnes
   * sans date connue arrivent en dernier). */
  memberIds: string[];
}

function mostFrequentRawName(persons: Person[]): string {
  const counts = new Map<string, number>();
  for (const p of persons) counts.set(p.nom, (counts.get(p.nom) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

/** Regroupe les personnes par nom de famille normalisé (casse/accents
 * ignorés — cf. `normalizeForComparison`, la même normalisation que le
 * détecteur de variantes de noms : uniformiser l'orthographe d'un nom
 * avant d'ouvrir cette vue lui fait directement gagner des membres) et
 * calcule, pour chaque famille ainsi reconstituée, des statistiques
 * descriptives : effectifs, étendue temporelle, longévité moyenne. Ignore
 * les personnes sans nom renseigné. Trié par effectif décroissant. */
export function buildFamilyOverview(persons: Person[]): FamilyOverview[] {
  const groups = new Map<string, Person[]>();
  for (const p of persons) {
    const key = normalizeForComparison(p.nom);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }

  const overview: FamilyOverview[] = [];
  for (const members of groups.values()) {
    let livingCount = 0;
    let deceasedCount = 0;
    let minYear: number | null = null;
    let maxYear: number | null = null;
    const lifespans: number[] = [];

    for (const p of members) {
      if (p.vivant) livingCount++;
      else deceasedCount++;

      const birthYear = parseYear(p.dateNaissance);
      if (birthYear !== null) {
        minYear = minYear === null ? birthYear : Math.min(minYear, birthYear);
        maxYear = maxYear === null ? birthYear : Math.max(maxYear, birthYear);
      }

      if (!p.vivant && p.dateNaissance && p.dateDécès) {
        const age = ageInYears(p.dateNaissance, p.dateDécès);
        if (age !== null && age >= 0) lifespans.push(age);
      }
    }

    const memberIds = [...members]
      .sort((a, b) => {
        if (!a.dateNaissance && !b.dateNaissance) return 0;
        if (!a.dateNaissance) return 1;
        if (!b.dateNaissance) return -1;
        return a.dateNaissance.localeCompare(b.dateNaissance);
      })
      .map((p) => p.id);

    overview.push({
      displayName: mostFrequentRawName(members),
      personCount: members.length,
      livingCount,
      deceasedCount,
      birthYearSpan: minYear !== null && maxYear !== null ? { min: minYear, max: maxYear } : null,
      averageLifespan:
        lifespans.length > 0 ? Math.round((lifespans.reduce((a, c) => a + c, 0) / lifespans.length) * 10) / 10 : null,
      lifespanSampleSize: lifespans.length,
      memberIds,
    });
  }

  return overview.sort((a, b) => b.personCount - a.personCount || a.displayName.localeCompare(b.displayName));
}
