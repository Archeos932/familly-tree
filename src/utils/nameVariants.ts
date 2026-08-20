import type { Person } from "../types/model";
import { levenshteinDistance, normalizeForComparison } from "./text";

export type NameField = "nom" | "prénom";

export interface NameVariant {
  value: string;
  personIds: string[];
}

export interface NameCluster {
  field: NameField;
  variants: NameVariant[];
  /** Orthographe suggérée (la plus fréquente ; en cas d'égalité, la
   * première par ordre alphabétique pour rester déterministe). */
  suggested: string;
  /** "identique" : même chaîne une fois casse/accents ignorés (très fiable,
   * ex. "Dupont" / "DUPONT"). "proche" : orthographes distinctes mais à
   * faible distance d'édition (ex. "Dupont" / "Dupond") — moins fiable,
   * peut être une coïncidence sur un nom court. */
  confidence: "identique" | "proche";
}

function fieldValue(p: Person, field: NameField): string {
  return (field === "nom" ? p.nom : p.prénom).trim();
}

function mostFrequent(variants: NameVariant[]): string {
  return [...variants].sort(
    (a, b) => b.personIds.length - a.personIds.length || a.value.localeCompare(b.value)
  )[0].value;
}

/** Seuil de distance d'édition toléré pour le tier "orthographe proche" —
 * plus permissif sur les noms longs (une lettre en plus/en moins pèse
 * proportionnellement moins) que sur les noms courts (où une différence
 * risque plus d'être une vraie homonymie plutôt qu'une coquille). */
function proximityThreshold(length: number): number {
  return length >= 6 ? 2 : 1;
}

/** Repère les groupes de personnes dont le prénom ou le nom semble être la
 * même valeur saisie différemment — casse/accents ("Dupont" / "DUPONT") ou
 * légère variation orthographique ("Dupont" / "Dupond") — pour proposer de
 * les uniformiser vers une seule orthographe. Ne modifie jamais rien :
 * signale seulement, avec une orthographe suggérée éditable par
 * l'utilisateur·rice. Les valeurs de moins de 3 caractères ne sont
 * comparées qu'en mode "identique" (le tier "proche" produirait trop de
 * faux positifs sur des chaînes courtes). */
export function findNameClusters(persons: Person[], field: NameField): NameCluster[] {
  const byRaw = new Map<string, string[]>();
  for (const p of persons) {
    const value = fieldValue(p, field);
    if (!value) continue;
    if (!byRaw.has(value)) byRaw.set(value, []);
    byRaw.get(value)!.push(p.id);
  }
  const rawEntries: NameVariant[] = [...byRaw.entries()].map(([value, personIds]) => ({ value, personIds }));

  const byNormalized = new Map<string, NameVariant[]>();
  for (const entry of rawEntries) {
    const key = normalizeForComparison(entry.value);
    if (!byNormalized.has(key)) byNormalized.set(key, []);
    byNormalized.get(key)!.push(entry);
  }

  const clusters: NameCluster[] = [];
  const consumed = new Set<string>();

  for (const variants of byNormalized.values()) {
    if (variants.length < 2) continue;
    for (const v of variants) consumed.add(v.value);
    clusters.push({ field, variants, suggested: mostFrequent(variants), confidence: "identique" });
  }

  const remaining = rawEntries.filter((e) => !consumed.has(e.value));
  const usedRemaining = new Set<string>();
  for (let i = 0; i < remaining.length; i++) {
    if (usedRemaining.has(remaining[i].value)) continue;
    const a = normalizeForComparison(remaining[i].value);
    if (a.length < 3) continue;
    const group = [remaining[i]];
    for (let j = i + 1; j < remaining.length; j++) {
      if (usedRemaining.has(remaining[j].value)) continue;
      const b = normalizeForComparison(remaining[j].value);
      if (b.length < 3) continue;
      if (levenshteinDistance(a, b) <= proximityThreshold(Math.max(a.length, b.length))) {
        group.push(remaining[j]);
        usedRemaining.add(remaining[j].value);
      }
    }
    if (group.length > 1) {
      usedRemaining.add(remaining[i].value);
      clusters.push({ field, variants: group, suggested: mostFrequent(group), confidence: "proche" });
    }
  }

  return clusters;
}
