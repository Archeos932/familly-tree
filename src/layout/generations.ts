import type { TreeGraph } from "./types";
import { parseYear } from "../utils/dates";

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

/** Écart moyen (années) supposé entre deux générations successives — sert de
 * référence pour estimer, à partir des dates de naissance connues, combien
 * de générations non renseignées manquent probablement au-dessus d'une
 * branche peu documentée (cf. `assignGenerations`). */
const DEFAULT_AVG_GENERATION_GAP_YEARS = 28;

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
 * - Plancher chronologique : la seule longueur de chaîne d'ancêtres CONNUS
 *   ne reflète pas l'époque réelle d'une branche — une branche peu
 *   documentée (ex. un·e conjoint·e "entré·e" dans l'arbre sans parents
 *   renseignés) atterrirait sinon tout en haut (génération 0), même né·e
 *   bien après l'ancêtre le plus ancien connu par ailleurs dans l'arbre.
 *   On calibre donc, à partir de l'année de naissance connue la plus
 *   ancienne de tout l'arbre, une génération "attendue" pour chaque groupe
 *   ayant au moins une date connue (round((année - épargne)/28 ans)), et on
 *   l'applique comme un PLANCHER (jamais un plafond) en plus du calcul
 *   structurel : ça ne peut donc jamais faire remonter un enfant au-dessus
 *   ou au niveau de son parent, seulement pousser vers le bas une branche
 *   trop peu documentée pour rejoindre approximativement ses contemporain·e·s
 *   d'autres branches.
 */
export function assignGenerations(
  graph: TreeGraph,
  options?: { avgGenerationGapYears?: number }
): GenerationResult {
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

  const avgGap = options?.avgGenerationGapYears ?? DEFAULT_AVG_GENERATION_GAP_YEARS;

  // Année de naissance connue la plus ancienne de chaque groupe (le minimum
  // entre ses membres — choix volontairement conservateur : pour un couple
  // dont un seul partenaire a une date connue, on se cale sur celle-ci
  // plutôt que d'ignorer le groupe ou de risquer une estimation trop
  // agressive avec une moyenne).
  const groupMinYear = new Map<string, number>();
  for (const person of graph.persons) {
    const year = parseYear(person.dateNaissance);
    if (year === null) continue;
    const g = dsu.find(P(person.id));
    const cur = groupMinYear.get(g);
    if (cur === undefined || year < cur) groupMinYear.set(g, year);
  }
  let epoch: number | null = null;
  for (const year of groupMinYear.values()) {
    if (epoch === null || year < epoch) epoch = year;
  }
  const chronoFloor = new Map<string, number>();
  if (epoch !== null) {
    for (const [g, year] of groupMinYear) {
      chronoFloor.set(g, Math.max(0, Math.round((year - epoch) / avgGap)));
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
    const floor = chronoFloor.get(group);
    if (floor !== undefined) best = Math.max(best, floor);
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
