/** Normalise une chaîne pour comparaison "insensible" à la casse et aux
 * accents ("Dupont" / "DUPONT" / "dupont" -> "dupont") — partagé entre les
 * détecteurs de doublons et de variantes de noms. */
export function normalizeForComparison(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

/** Distance de Levenshtein (nombre minimal d'insertions/suppressions/
 * substitutions pour passer de `a` à `b`) — mesure standard de proximité
 * orthographique, utilisée pour repérer des variantes probables d'un même
 * nom ("Dupont" / "Dupond"). Implémentation classique à deux lignes de
 * programmation dynamique (O(n*m) en temps, O(min(n,m)) en mémoire). */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  let curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}
