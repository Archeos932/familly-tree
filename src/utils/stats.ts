import type { TreeDoc } from "../store/treeStore";
import type { LayoutResult } from "../layout/types";
import type { Person } from "../types/model";
import { ageInYears } from "./dates";

export interface TopEntry {
  label: string;
  count: number;
}

export interface CompletenessStat {
  field: string;
  label: string;
  known: number;
  total: number;
}

/** En dessous de cette taille d'échantillon, une moyenne (ex. longévité)
 * n'est plus vraiment représentative — l'UI l'affiche avec un
 * avertissement plutôt que comme un chiffre fiable. */
export const MIN_MEANINGFUL_SAMPLE = 3;

export interface TreeStats {
  personCount: number;
  unionCount: number;
  livingCount: number;
  deceasedCount: number;
  /** Moyenne (années, arrondie à 1 décimale) des durées de vie complètes
   * (naissance ET décès connus) — `null` s'il n'y a aucun échantillon. */
  averageLifespan: number | null;
  lifespanSampleSize: number;
  oldestLiving: { id: string; nom: string; age: number } | null;
  topPrénoms: TopEntry[];
  topLieux: TopEntry[];
  largestSiblingGroup: { count: number; unionId: string } | null;
  generationCount: number | null;
  widestGeneration: { generation: number; count: number } | null;
  /** Taux de remplissage de chaque champ — pour prioriser où enrichir
   * l'arbre plutôt que de deviner. */
  completeness: CompletenessStat[];
}

function topN(counts: Map<string, number>, n: number): TopEntry[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([label, count]) => ({ label, count }));
}

/** Calcule les statistiques descriptives d'un arbre : effectifs, longévité
 * moyenne, prénoms/lieux les plus fréquents, fratrie la plus large, et
 * (si un layout est fourni) profondeur et largeur maximale de l'arbre. Pure
 * — aucune dépendance au DOM, testable indépendamment du rendu. */
export function computeStats(doc: TreeDoc, layout: LayoutResult | null): TreeStats {
  const persons = Object.values(doc.persons);
  const unions = Object.values(doc.unions);

  let livingCount = 0;
  let deceasedCount = 0;
  const lifespans: number[] = [];
  let oldestLiving: { id: string; nom: string; age: number } | null = null;
  const prénomCounts = new Map<string, number>();
  const lieuCounts = new Map<string, number>();

  for (const p of persons) {
    if (p.vivant) livingCount++;
    else deceasedCount++;

    if (p.prénom) prénomCounts.set(p.prénom, (prénomCounts.get(p.prénom) ?? 0) + 1);
    for (const lieu of [p.lieuNaissance, p.lieuDécès]) {
      if (lieu) lieuCounts.set(lieu, (lieuCounts.get(lieu) ?? 0) + 1);
    }

    if (!p.vivant && p.dateNaissance && p.dateDécès) {
      const age = ageInYears(p.dateNaissance, p.dateDécès);
      if (age !== null && age >= 0) lifespans.push(age);
    }
    if (p.vivant && p.dateNaissance) {
      const age = ageInYears(p.dateNaissance);
      if (age !== null && age >= 0 && (!oldestLiving || age > oldestLiving.age)) {
        oldestLiving = { id: p.id, nom: `${p.prénom} ${p.nom}`.trim(), age };
      }
    }
  }

  const averageLifespan =
    lifespans.length > 0
      ? Math.round((lifespans.reduce((a, c) => a + c, 0) / lifespans.length) * 10) / 10
      : null;

  let largestSiblingGroup: { count: number; unionId: string } | null = null;
  for (const u of unions) {
    if (u.enfants.length > 0 && (!largestSiblingGroup || u.enfants.length > largestSiblingGroup.count)) {
      largestSiblingGroup = { count: u.enfants.length, unionId: u.id };
    }
  }

  let widestGeneration: { generation: number; count: number } | null = null;
  if (layout) {
    const perGen = new Map<number, number>();
    for (const n of layout.nodes) {
      if (n.kind !== "person") continue;
      perGen.set(n.generation, (perGen.get(n.generation) ?? 0) + 1);
    }
    for (const [generation, count] of perGen) {
      if (!widestGeneration || count > widestGeneration.count) widestGeneration = { generation, count };
    }
  }

  const completeness = computeCompleteness(persons);

  return {
    personCount: persons.length,
    unionCount: unions.length,
    livingCount,
    deceasedCount,
    averageLifespan,
    lifespanSampleSize: lifespans.length,
    oldestLiving,
    topPrénoms: topN(prénomCounts, 5),
    topLieux: topN(lieuCounts, 5),
    largestSiblingGroup,
    generationCount: layout?.generationCount ?? null,
    widestGeneration,
    completeness,
  };
}

/** Taux de remplissage de chaque champ, pour prioriser où enrichir l'arbre.
 * Les champs de décès ne sont comptés que parmi les personnes décédées
 * (compter les vivant·e·s "sans date de décès" serait trompeur — c'est
 * attendu, pas un manque de données). Exportée séparément pour être
 * testable indépendamment du reste des statistiques. */
export function computeCompleteness(persons: Person[]): CompletenessStat[] {
  const deceased = persons.filter((p) => !p.vivant);
  const stats: CompletenessStat[] = [
    { field: "sexe", label: "Sexe renseigné", known: persons.filter((p) => p.sexe !== "inconnu").length, total: persons.length },
    { field: "dateNaissance", label: "Date de naissance", known: persons.filter((p) => !!p.dateNaissance).length, total: persons.length },
    { field: "lieuNaissance", label: "Lieu de naissance", known: persons.filter((p) => !!p.lieuNaissance).length, total: persons.length },
    { field: "profession", label: "Profession", known: persons.filter((p) => !!p.profession).length, total: persons.length },
    { field: "photo", label: "Photo", known: persons.filter((p) => !!p.photo).length, total: persons.length },
  ];
  if (deceased.length > 0) {
    stats.push(
      { field: "dateDécès", label: "Date de décès (parmi les décédé·e·s)", known: deceased.filter((p) => !!p.dateDécès).length, total: deceased.length },
      { field: "lieuDécès", label: "Lieu de décès (parmi les décédé·e·s)", known: deceased.filter((p) => !!p.lieuDécès).length, total: deceased.length }
    );
  }
  return stats;
}
