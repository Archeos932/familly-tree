const MOIS_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

/** Formate une date ISO 8601 potentiellement partielle ("1923",
 * "1923-05" ou "1923-05-14") en français, avec la précision disponible :
 * "1923", "mai 1923" ou "14 mai 1923". */
export function formatPartialDate(iso?: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  if (!y) return "";
  if (d && m) return `${parseInt(d, 10)} ${MOIS_FR[parseInt(m, 10) - 1] ?? m} ${y}`;
  if (m) return `${MOIS_FR[parseInt(m, 10) - 1] ?? m} ${y}`;
  return y;
}

export type DatePrecision = "jour" | "mois" | "année";

/** Déduit la précision d'une date ISO 8601 partielle de sa longueur — pas
 * de champ de précision séparé dans le modèle de données (cf.
 * PartialDateInput). */
export function precisionOf(value: string | undefined): DatePrecision {
  if (!value) return "jour";
  if (value.length === 4) return "année";
  if (value.length === 7) return "mois";
  return "jour";
}

export function parseYear(iso?: string): number | null {
  if (!iso) return null;
  const y = parseInt(iso.slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
}

/** Âge en années pleines entre une date de naissance et une date de fin
 * (décès, ou aujourd'hui si omise), toutes deux potentiellement partielles.
 * Affine avec le mois/jour quand les deux dates sont assez précises pour ne
 * pas arrondir systématiquement à l'année civile ; retombe sur une simple
 * différence d'année sinon. `null` si la date de naissance est inconnue. */
export function ageInYears(birth?: string, end?: string): number | null {
  const by = parseYear(birth);
  const endIso = end ?? new Date().toISOString().slice(0, 10);
  const ey = parseYear(endIso);
  if (by === null || ey === null) return null;
  let age = ey - by;
  const bParts = birth!.split("-").map(Number);
  const eParts = endIso.split("-").map(Number);
  if (bParts.length >= 2 && eParts.length >= 2) {
    const [, bm] = bParts;
    const [, em] = eParts;
    const monthNotReached = em < bm || (em === bm && bParts.length >= 3 && eParts.length >= 3 && eParts[2] < bParts[2]);
    if (monthNotReached) age -= 1;
  }
  return age;
}
