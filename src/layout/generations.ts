import type { TreeGraph } from "./types";

/** Union-Find simple, utilisé pour fusionner les partenaires d'une même union
 * dans une même "classe de génération" (ils doivent toujours être sur la
 * même rangée). */
class DSU {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    // path compression
    let cur = x;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export interface GenerationResult {
  /** génération par id de personne */
  personGeneration: Map<string, number>;
  /** génération par id d'union */
  unionGeneration: Map<string, number>;
  /** groupe (classe de génération) par id de personne ou d'union (préfixé) */
  groupOf: Map<string, string>;
  /** arêtes union->enfant coupées car elles fermaient un cycle (consanguinité) */
  cutBackEdges: { unionId: string; childId: string }[];
  generationCount: number;
}

const P = (id: string) => "p:" + id;
const U = (id: string) => "u:" + id;

/**
 * Passe 1 : attribution des générations.
 *
 * - Fusionne (DSU) chaque union avec TOUS ses partenaires : ils partagent
 *   forcément la même rangée, y compris à travers des remariages en chaîne.
 * - Construit un DAG au niveau des groupes (arêtes union -> enfant, poids 1).
 * - Longest-path par mémoïsation avec détection de cycle via pile de
 *   récursion : une arête qui referme un cycle (mariage consanguin) est
 *   coupée et renvoyée dans `cutBackEdges` pour être tracée en pointillé.
 *   Cette détection garantit qu'on ne boucle jamais à l'infini.
 */
export function assignGenerations(graph: TreeGraph): GenerationResult {
  const dsu = new DSU();

  for (const person of graph.persons) dsu.find(P(person.id));
  for (const union of graph.unions) {
    dsu.find(U(union.id));
    for (const partnerId of union.partenaires) {
      dsu.union(U(union.id), P(partnerId));
    }
  }

  // Arêtes group(union) -> group(enfant), avec l'info d'origine pour le
  // routage / la coupe de cycle.
  const incoming = new Map<
    string,
    { from: string; unionId: string; childId: string }[]
  >();
  const allGroups = new Set<string>();

  for (const person of graph.persons) allGroups.add(dsu.find(P(person.id)));
  for (const union of graph.unions) {
    allGroups.add(dsu.find(U(union.id)));
    const fromGroup = dsu.find(U(union.id));
    for (const enfant of union.enfants) {
      const toGroup = dsu.find(P(enfant.personId));
      if (!incoming.has(toGroup)) incoming.set(toGroup, []);
      incoming.get(toGroup)!.push({
        from: fromGroup,
        unionId: union.id,
        childId: enfant.personId,
      });
    }
  }

  const memo = new Map<string, number>();
  const recStack = new Set<string>();
  const cutBackEdges: { unionId: string; childId: string }[] = [];

  function computeGen(group: string): number {
    const cached = memo.get(group);
    if (cached !== undefined) return cached;
    if (recStack.has(group)) {
      // Cycle détecté : on ne redescend pas, l'appelant traitera cette
      // arête comme une arête de retour (dashed) et l'ignorera pour le
      // calcul de génération.
      return -Infinity;
    }
    recStack.add(group);
    let best = 0;
    const edges = incoming.get(group) ?? [];
    for (const edge of edges) {
      const r = computeGen(edge.from);
      if (r === -Infinity) {
        cutBackEdges.push({ unionId: edge.unionId, childId: edge.childId });
        continue;
      }
      best = Math.max(best, r + 1);
    }
    recStack.delete(group);
    memo.set(group, best);
    return best;
  }

  for (const group of allGroups) computeGen(group);

  const personGeneration = new Map<string, number>();
  const unionGeneration = new Map<string, number>();
  const groupOf = new Map<string, string>();

  for (const person of graph.persons) {
    const g = dsu.find(P(person.id));
    groupOf.set(person.id, g);
    personGeneration.set(person.id, memo.get(g) ?? 0);
  }
  for (const union of graph.unions) {
    const g = dsu.find(U(union.id));
    groupOf.set("union:" + union.id, g);
    unionGeneration.set(union.id, memo.get(g) ?? 0);
  }

  let generationCount = 0;
  for (const g of personGeneration.values())
    generationCount = Math.max(generationCount, g + 1);
  for (const g of unionGeneration.values())
    generationCount = Math.max(generationCount, g + 1);

  return {
    personGeneration,
    unionGeneration,
    groupOf,
    cutBackEdges,
    generationCount,
  };
}
