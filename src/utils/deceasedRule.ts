import type { Person } from "../types/model";
import { parseYear } from "./dates";

/** Année de naissance en dessous de laquelle une personne est présumée
 * décédée par défaut — repère raisonnable (personne aurait >110 ans
 * aujourd'hui), personnalisable dans les Paramètres. */
export function defaultDeceasedThresholdYear(): number {
  return new Date().getFullYear() - 110;
}

const STORAGE_KEY = "familytree:deceased-threshold-year";

/** Lit le seuil personnalisé en localStorage (persiste au niveau de
 * l'application, pas du fichier .gene — un même réglage sert pour tous les
 * arbres ouverts). Retombe sur `defaultDeceasedThresholdYear()` si absent
 * ou invalide. */
export function loadDeceasedThresholdYear(): number {
  if (typeof window === "undefined") return defaultDeceasedThresholdYear();
  const raw = window.localStorage.getItem(STORAGE_KEY);
  const year = raw ? parseInt(raw, 10) : NaN;
  return Number.isFinite(year) ? year : defaultDeceasedThresholdYear();
}

export function saveDeceasedThresholdYear(year: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, String(year));
}

/** Ids des personnes actuellement marquées vivantes mais nées avant `year`
 * (année strictement inférieure) — celles que la règle "présumé·e
 * décédé·e" concernerait. Pure, testable indépendamment du store : ignore
 * les personnes sans date de naissance connue (on ne présume rien sans
 * donnée). */
export function findLivingBornBeforeYear(persons: Person[], year: number): string[] {
  const result: string[] = [];
  for (const p of persons) {
    if (!p.vivant) continue;
    const birthYear = parseYear(p.dateNaissance);
    if (birthYear !== null && birthYear < year) result.push(p.id);
  }
  return result;
}
