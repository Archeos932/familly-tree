function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Score de correspondance floue simple : sous-séquence + bonus pour les
 * préfixes / correspondances contiguës. Retourne null si aucune
 * correspondance, sinon un score (plus haut = meilleur). */
export function fuzzyScore(query: string, target: string): number | null {
  const q = normalize(query.trim());
  const t = normalize(target);
  if (q.length === 0) return 0;
  if (t.includes(q)) {
    return 1000 - t.indexOf(q) - Math.abs(t.length - q.length) * 0.1;
  }
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      streak++;
      score += streak;
    } else {
      streak = 0;
    }
  }
  if (qi < q.length) return null;
  return score;
}
