import type { Person, Sexe, Union } from "../types/model";
import type { TreeGraph } from "./types";
import type { GenerationResult } from "./generations";
import type { HopEdge, VirtualNodeInfo } from "./virtualNodes";

/** Rang de positionnement gauche→droite par sexe (convention classique des
 * arbres généalogiques : l'homme à gauche, la femme à droite). Ne s'applique
 * que lorsque les deux sexes sont connus ET différents — sinon on respecte
 * l'ordre déclaré dans `union.partenaires`. */
function sexeSideRank(sexe: Sexe): number {
  if (sexe === "M") return 0;
  if (sexe === "F") return 2;
  return 1;
}

export interface RowBlock {
  id: string;
  generation: number;
  /** séquence de nœuds (personId / unionId / virtualId) formant la chaîne
   * couple->union->couple à l'intérieur du bloc. Ordre gauche-à-droite. */
  order: string[];
  isVirtual: boolean;
  primaryParentUnionId?: string;
  primarySortDate?: string;
  /** clé de tri secondaire déterministe = rang d'apparition dans le graphe
   * d'entrée (le plus petit du bloc). Volontairement PAS basé sur l'id
   * (un id est un UUID généré aléatoirement : trier dessus placerait un
   * côté de famille à gauche ou à droite de façon arbitraire et instable
   * d'une modification à l'autre). */
  tieKey: number;
}

export interface OrderingResult {
  rows: RowBlock[][];
  blockOfNode: Map<string, RowBlock>;
  /** Nombre exact de croisements résiduels entre traits union→enfant (au
   * niveau bloc) dans l'agencement final retenu — 0 si l'arbre a pu être
   * dessiné sans aucun trait qui en croise un autre. */
  crossingCount: number;
}

function linearizeGroup(
  memberPersonIds: string[],
  memberUnionIds: string[],
  unionsById: Map<string, Union>,
  personsById: Map<string, Person>,
  appearanceRank: Map<string, number>
): string[] {
  if (memberPersonIds.length === 0 && memberUnionIds.length === 1) {
    return [memberUnionIds[0]];
  }
  if (memberUnionIds.length === 0) {
    // groupe = une seule personne, sans union
    return [...memberPersonIds];
  }

  const byAppearance = (a: string, b: string) =>
    (appearanceRank.get(a) ?? 0) - (appearanceRank.get(b) ?? 0);

  const personSet = new Set(memberPersonIds);
  const unionSet = new Set(memberUnionIds);
  // adjacence locale personId <-> unionId
  const personUnions = new Map<string, string[]>();
  for (const pid of memberPersonIds) personUnions.set(pid, []);
  for (const uid of memberUnionIds) {
    const u = unionsById.get(uid)!;
    for (const partnerId of u.partenaires) {
      if (personSet.has(partnerId)) personUnions.get(partnerId)!.push(uid);
    }
  }

  // point de départ : une personne de degré minimal (extrémité de chaîne).
  // Départage déterministe, dans l'ordre : (1) sexe — convention classique
  // homme à gauche / femme à droite, quand les deux sexes du couple sont
  // connus et différents ; (2) ordre d'apparition dans le graphe d'entrée —
  // jamais l'id, qui est un UUID sans rapport avec la structure familiale.
  const sortedPersons = [...memberPersonIds].sort((a, b) => {
    const degDiff = personUnions.get(a)!.length - personUnions.get(b)!.length;
    if (degDiff !== 0) return degDiff;
    const sexeDiff =
      sexeSideRank(personsById.get(a)?.sexe ?? "inconnu") -
      sexeSideRank(personsById.get(b)?.sexe ?? "inconnu");
    if (sexeDiff !== 0) return sexeDiff;
    return byAppearance(a, b);
  });
  const start = sortedPersons[0];

  const visitedP = new Set<string>();
  const visitedU = new Set<string>();
  const seq: string[] = [];

  function visitPerson(pid: string) {
    if (visitedP.has(pid)) return;
    visitedP.add(pid);
    seq.push(pid);
    const unions = [...personUnions.get(pid)!].sort(byAppearance);
    for (const uid of unions) visitUnion(uid);
  }
  function visitUnion(uid: string) {
    if (visitedU.has(uid)) return;
    visitedU.add(uid);
    seq.push(uid);
    const u = unionsById.get(uid)!;
    // ordre gauche→droite des partenaires : sexe connu et différent en
    // priorité (homme à gauche), sinon l'ordre déclaré dans l'union (celui
    // choisi à la création : premier partenaire = premier "côté") — jamais
    // un tri sur l'id, qui ferait sauter un côté de la famille au hasard
    // d'une génération à l'autre.
    const partners = u.partenaires
      .filter((p) => personSet.has(p))
      .map((p, i) => ({ p, i }))
      .sort((a, b) => {
        const sexeDiff =
          sexeSideRank(personsById.get(a.p)?.sexe ?? "inconnu") -
          sexeSideRank(personsById.get(b.p)?.sexe ?? "inconnu");
        return sexeDiff !== 0 ? sexeDiff : a.i - b.i;
      })
      .map(({ p }) => p);
    for (const pid of partners) visitPerson(pid);
  }

  visitPerson(start);
  // au cas où le groupe serait déconnecté (ne devrait pas arriver via DSU)
  for (const pid of sortedPersons) visitPerson(pid);
  for (const uid of [...unionSet].sort(byAppearance)) visitUnion(uid);

  return seq;
}

/** PRNG déterministe (mulberry32) à partir d'une graine entière : pour une
 * même graine, produit toujours la même séquence — indispensable pour que
 * deux essais avec la même graine donnent le même agencement (débogage,
 * tests). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildOrdering(
  graph: TreeGraph,
  gens: GenerationResult,
  virtualNodes: VirtualNodeInfo[],
  hopEdges: HopEdge[],
  iterations = 6,
  rngSeed?: number
): OrderingResult {
  // Écart maximal (en unités d'index de rangée, espacées de 1) ajouté au
  // barycentre de chaque bloc mobile avant le tri — assez petit pour ne
  // jamais l'emporter sur un vrai écart de barycentre (>= 1 entre deux
  // positions distinctes), assez grand pour faire basculer les quasi-égalités
  // vers un ordre différent d'un essai à l'autre. `undefined` (par défaut)
  // = aucune perturbation, agencement 100% déterministe.
  const rng = rngSeed !== undefined ? mulberry32(rngSeed) : null;
  const BARYCENTER_JITTER = 0.4;
  const unionsById = new Map(graph.unions.map((u) => [u.id, u]));
  const personsById = new Map(graph.persons.map((p) => [p.id, p]));

  // rang d'apparition dans le graphe d'entrée (personnes puis unions) —
  // sert de tie-break déterministe partout où l'algorithme doit choisir un
  // ordre gauche-droite, à la place de l'id (UUID sans signification
  // familiale, qui ferait sauter les branches d'un côté à l'autre de façon
  // arbitraire et instable).
  const appearanceRank = new Map<string, number>();
  graph.persons.forEach((p, i) => appearanceRank.set(p.id, i));
  graph.unions.forEach((u, i) => appearanceRank.set(u.id, graph.persons.length + i));

  // Regrouper personnes/unions par groupe DSU (= bloc), par génération.
  const groupMembers = new Map<
    string,
    { persons: string[]; unions: string[]; generation: number }
  >();
  for (const person of graph.persons) {
    const g = gens.groupOf.get(person.id)!;
    if (!groupMembers.has(g))
      groupMembers.set(g, {
        persons: [],
        unions: [],
        generation: gens.personGeneration.get(person.id) ?? 0,
      });
    groupMembers.get(g)!.persons.push(person.id);
  }
  for (const union of graph.unions) {
    const g = gens.groupOf.get("union:" + union.id)!;
    if (!groupMembers.has(g))
      groupMembers.set(g, {
        persons: [],
        unions: [],
        generation: gens.unionGeneration.get(union.id) ?? 0,
      });
    groupMembers.get(g)!.unions.push(union.id);
  }

  const blocksById = new Map<string, RowBlock>();
  const rows: RowBlock[][] = [];
  const ensureRow = (g: number) => {
    while (rows.length <= g) rows.push([]);
    return rows[g];
  };

  for (const [groupId, members] of groupMembers) {
    const order = linearizeGroup(
      members.persons,
      members.unions,
      unionsById,
      personsById,
      appearanceRank
    );
    const tieKey = order.reduce(
      (min, id) => Math.min(min, appearanceRank.get(id) ?? Infinity),
      Infinity
    );
    const block: RowBlock = {
      id: "block:" + groupId,
      generation: members.generation,
      order,
      isVirtual: false,
      tieKey: Number.isFinite(tieKey) ? tieKey : 0,
    };
    blocksById.set(block.id, block);
    ensureRow(members.generation).push(block);
  }

  for (const vn of virtualNodes) {
    const block: RowBlock = {
      id: "block:" + vn.id,
      generation: vn.generation,
      order: [vn.id],
      isVirtual: true,
      tieKey: appearanceRank.get(vn.unionId) ?? 0,
    };
    blocksById.set(block.id, block);
    ensureRow(vn.generation).push(block);
  }

  const blockOfNode = new Map<string, RowBlock>();
  for (const block of blocksById.values()) {
    for (const nodeId of block.order) blockOfNode.set(nodeId, block);
  }

  // primaryParentUnionId + date de tri (fratrie) : première arête
  // union->enfant (hors virtuel) rencontrée pour un bloc donné.
  for (const edge of hopEdges) {
    if (edge.toKind !== "child") continue;
    const block = blockOfNode.get(edge.childId);
    if (!block || block.primaryParentUnionId) continue;
    block.primaryParentUnionId = edge.unionId;
    block.primarySortDate = personsById.get(edge.childId)?.dateNaissance;
  }

  function applySiblingContiguity(row: RowBlock[]) {
    const groups = new Map<string, RowBlock[]>();
    const orderOfFirstAppearance: string[] = [];
    const singles: RowBlock[] = [];
    for (const b of row) {
      if (b.primaryParentUnionId) {
        const key = b.primaryParentUnionId;
        if (!groups.has(key)) {
          groups.set(key, []);
          orderOfFirstAppearance.push(key);
        }
        groups.get(key)!.push(b);
      } else {
        singles.push(b);
      }
    }
    // reconstruire la rangée en respectant l'ordre d'apparition des blocs
    // (mélange groupes de fratrie + blocs isolés), chaque groupe de fratrie
    // devenant contigu et trié par date de naissance.
    const result: RowBlock[] = [];
    const seenGroups = new Set<string>();
    for (const b of row) {
      if (b.primaryParentUnionId) {
        const key = b.primaryParentUnionId;
        if (seenGroups.has(key)) continue;
        seenGroups.add(key);
        const siblings = [...groups.get(key)!].sort((a, b2) => {
          const da = a.primarySortDate;
          const db = b2.primarySortDate;
          if (da && db) return da.localeCompare(db);
          if (da) return -1;
          if (db) return 1;
          return a.tieKey - b2.tieKey;
        });
        result.push(...siblings);
      } else {
        result.push(b);
      }
    }
    row.splice(0, row.length, ...result);
  }

  // ordre initial : pour la rangée 0, ordre d'apparition dans graph.persons ;
  // pour les suivantes, ordre d'apparition via les hop edges depuis la
  // rangée précédente.
  for (const row of rows) {
    row.sort((a, b) => a.tieKey - b.tieKey);
    applySiblingContiguity(row);
  }
  {
    const row0Order: RowBlock[] = [];
    const seen = new Set<string>();
    for (const p of graph.persons) {
      const b = blockOfNode.get(p.id);
      if (b && b.generation === 0 && !seen.has(b.id)) {
        seen.add(b.id);
        row0Order.push(b);
      }
    }
    for (const b of rows[0] ?? []) {
      if (!seen.has(b.id)) {
        seen.add(b.id);
        row0Order.push(b);
      }
    }
    if (rows[0]) rows[0] = row0Order;
  }

  // Référence enrichie d'une arête bloc -> bloc voisin : on garde le nœud
  // précis (personId/unionId) auquel elle s'accroche dans le bloc voisin,
  // pas seulement l'id du bloc. Sert à départager deux blocs qui tirent
  // vers exactement la même cible (ex : la famille du père ET celle de la
  // mère d'un même couple, qui pointent toutes deux vers CE couple) en
  // regardant de quel côté (gauche = mari, droite = épouse, cf.
  // sexeSideRank) chacun s'y accroche, au lieu de trancher arbitrairement
  // par ordre d'apparition dans le fichier.
  interface BlockEdgeRef {
    blockId: string;
    nodeId: string;
    /** vrai si cette arête correspond au lien de filiation "de sang"
     * retenu comme référence pour ce bloc (primaryParentUnionId) plutôt
     * qu'à un lien de belle-famille. Uniquement pertinent pour `incoming`. */
    isPrimary: boolean;
  }
  const outgoing = new Map<string, BlockEdgeRef[]>(); // blockId -> [{blockId: childBlockId, nodeId: childPersonId}]
  const incoming = new Map<string, BlockEdgeRef[]>(); // blockId -> [{blockId: parentBlockId, nodeId: parentUnionId}]
  for (const edge of hopEdges) {
    const fromBlock = blockOfNode.get(edge.fromId);
    const toBlock = blockOfNode.get(edge.toId);
    if (!fromBlock || !toBlock) continue;
    if (!outgoing.has(fromBlock.id)) outgoing.set(fromBlock.id, []);
    outgoing.get(fromBlock.id)!.push({ blockId: toBlock.id, nodeId: edge.toId, isPrimary: false });
    if (!incoming.has(toBlock.id)) incoming.set(toBlock.id, []);
    incoming.get(toBlock.id)!.push({
      blockId: fromBlock.id,
      nodeId: edge.fromId,
      isPrimary: edge.unionId === toBlock.primaryParentUnionId,
    });
  }

  function indexMap(row: RowBlock[]): Map<string, number> {
    const m = new Map<string, number>();
    row.forEach((b, i) => m.set(b.id, i));
    return m;
  }

  /** Rang gauche→droite (0..1) d'un nœud à l'intérieur de son bloc — sert à
   * savoir de quel côté (mari/épouse, aîné/cadet…) un bloc voisin s'y
   * accroche. */
  function localRank(blockId: string, nodeId: string): number {
    const block = blocksById.get(blockId);
    if (!block || block.order.length <= 1) return 0.5;
    const idx = block.order.indexOf(nodeId);
    if (idx < 0) return 0.5;
    return idx / (block.order.length - 1);
  }

  /** Poids d'un lien de filiation "de sang" (primaryParentUnionId) par
   * rapport à un lien de belle-famille dans le calcul du barycentre — sans
   * ça, un couple dont les deux membres ont des parents connus à la même
   * génération se retrouve tiré à mi-chemin entre sa propre fratrie et sa
   * belle-famille au lieu de rester avec ses frères et sœurs (même logique
   * que PRIMARY_PARENT_WEIGHT dans coordinates.ts, appliquée ici au tri
   * discret des blocs plutôt qu'aux coordonnées continues). */
  const PRIMARY_PARENT_ORDER_WEIGHT = 8;

  function sweep(rowIdx: number, neighborMap: Map<string, number>, refs: Map<string, BlockEdgeRef[]>) {
    const row = rows[rowIdx];
    if (!row) return;
    // Un bloc sans aucun lien vers la rangée voisine (personne isolée,
    // racine sans parent connu, feuille sans enfant…) n'a pas de barycentre
    // significatif : le comparer à l'index d'un bloc connecté (qui vit dans
    // l'échelle de la rangée VOISINE, potentiellement beaucoup plus petite)
    // pouvait le faire sauter au hasard devant d'autres blocs. On ne
    // réordonne donc que les blocs qui ont réellement un barycentre, en les
    // laissant uniquement s'échanger entre eux, aux emplacements qu'ils
    // occupaient déjà — les blocs non connectés restent immobiles.
    const barycenter = new Map<string, number>();
    const movableIndices: number[] = [];
    row.forEach((b, i) => {
      const neighbors = refs.get(b.id) ?? [];
      const weighted: { pos: number; w: number }[] = [];
      for (const nb of neighbors) {
        const pos = neighborMap.get(nb.blockId);
        if (pos === undefined) continue;
        weighted.push({ pos, w: nb.isPrimary ? PRIMARY_PARENT_ORDER_WEIGHT : 1 });
      }
      if (weighted.length > 0) {
        const totalW = weighted.reduce((a, c) => a + c.w, 0);
        let value = weighted.reduce((a, c) => a + c.pos * c.w, 0) / totalW;
        if (rng) value += (rng() - 0.5) * BARYCENTER_JITTER;
        barycenter.set(b.id, value);
        movableIndices.push(i);
      }
    });
    // Départage des barycentres identiques (ou quasi) : deux blocs qui
    // tirent vers la même cible — typiquement la famille du père et celle
    // de la mère d'un même couple — sont ordonnés selon le côté (mari à
    // gauche / épouse à droite) où chacun s'accroche dans le(s) bloc(s)
    // voisin(s), pour que "la famille du père reste à gauche, celle de la
    // mère à droite" se vérifie à CHAQUE génération, de façon récursive,
    // et non seulement selon l'ordre d'apparition dans le fichier.
    function attachmentSideKey(blockId: string): number {
      const neighbors = refs.get(blockId) ?? [];
      if (neighbors.length === 0) return 0.5;
      const ranks = neighbors.map((nb) => localRank(nb.blockId, nb.nodeId));
      return ranks.reduce((a, c) => a + c, 0) / ranks.length;
    }
    if (movableIndices.length > 1) {
      const movableBlocks = movableIndices.map((i) => row[i]);
      movableBlocks.sort((a, b) => {
        const diff = barycenter.get(a.id)! - barycenter.get(b.id)!;
        if (Math.abs(diff) > 1e-9) return diff;
        const sideDiff = attachmentSideKey(a.id) - attachmentSideKey(b.id);
        if (Math.abs(sideDiff) > 1e-9) return sideDiff;
        return a.tieKey - b.tieKey;
      });
      movableIndices.forEach((slot, k) => {
        row[slot] = movableBlocks[k];
      });
    }
    applySiblingContiguity(row);
  }

  // Le barycentre (moyenne) n'est pas garanti de converger de façon
  // monotone : une itération peut ponctuellement AUGMENTER le nombre réel
  // de croisements avant qu'une itération suivante ne rattrape la
  // situation. Comme la qualité visuelle (zéro croisement) prime sur tout
  // le reste — quitte à ce que l'arbre soit plus large/plus haut — on
  // mesure le nombre EXACT de croisements après chaque passe et on garde
  // en mémoire le meilleur agencement rencontré, plutôt que de faire
  // confiance à la toute dernière itération.
  let bestCrossings = Infinity;
  let bestSnapshot = snapshotOrder(rows);
  function checkpoint() {
    const c = countTotalCrossings(rows, incoming);
    if (c < bestCrossings) {
      bestCrossings = c;
      bestSnapshot = snapshotOrder(rows);
    }
  }

  for (let iter = 0; iter < iterations; iter++) {
    for (let r = 1; r < rows.length; r++) {
      sweep(r, indexMap(rows[r - 1]), incoming);
    }
    for (let r = rows.length - 2; r >= 0; r--) {
      sweep(r, indexMap(rows[r + 1]), outgoing);
    }
    checkpoint();
  }

  // Le barycentre peut aussi rester bloqué sur un croisement local (deux
  // blocs à barycentre quasi identique mais dont l'échange réduirait le
  // nombre réel de croisements). On affine donc avec une passe de
  // "transposition" (heuristique classique de Sugiyama) : on essaie
  // d'échanger chaque paire de blocs adjacents et on ne garde l'échange
  // que s'il diminue strictement le nombre de croisements comptés
  // exactement (vers la rangée du dessus ET celle du dessous). On échange
  // des "super-unités" (une fratrie contiguë comptant comme un seul bloc)
  // pour ne jamais briser la contrainte de contiguïté de la fratrie. Cette
  // passe est monotone (elle ne peut que faire baisser le total), donc on
  // vérifie une dernière fois après coup.
  transposeRefine(rows, incoming, outgoing);
  checkpoint();

  restoreOrder(rows, blocksById, bestSnapshot);

  return { rows, blockOfNode, crossingCount: bestCrossings };
}

/** Copie l'ordre courant des blocs de chaque rangée (juste leurs ids), pour
 * pouvoir y revenir si une passe ultérieure s'avère pire. */
function snapshotOrder(rows: RowBlock[][]): string[][] {
  return rows.map((row) => row.map((b) => b.id));
}

function restoreOrder(
  rows: RowBlock[][],
  blocksById: Map<string, RowBlock>,
  snapshot: string[][]
) {
  for (let r = 0; r < rows.length; r++) {
    rows[r] = snapshot[r].map((id) => blocksById.get(id)!);
  }
}

/** Nombre total de croisements entre arêtes (au niveau bloc) sur
 * l'ensemble des paires de rangées adjacentes, pour l'agencement courant. */
function countTotalCrossings(rows: RowBlock[][], incoming: Map<string, { blockId: string }[]>): number {
  let total = 0;
  for (let r = 1; r < rows.length; r++) {
    const upIndex = new Map<string, number>();
    rows[r - 1].forEach((b, i) => upIndex.set(b.id, i));
    const edges: [number, number][] = [];
    rows[r].forEach((b, downPos) => {
      for (const up of incoming.get(b.id) ?? []) {
        const upPos = upIndex.get(up.blockId);
        if (upPos !== undefined) edges.push([upPos, downPos]);
      }
    });
    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        const [ua, da] = edges[i];
        const [ub, db] = edges[j];
        if ((ua - ub) * (da - db) < 0) total++;
      }
    }
  }
  return total;
}

/** Regroupe les blocs consécutifs d'une même fratrie (même
 * primaryParentUnionId) en une seule "super-unité" indivisible, pour que la
 * passe de transposition ne puisse jamais les séparer. */
function getSuperUnits(row: RowBlock[]): RowBlock[][] {
  const units: RowBlock[][] = [];
  for (const b of row) {
    const last = units[units.length - 1];
    if (
      last &&
      b.primaryParentUnionId &&
      last[0].primaryParentUnionId === b.primaryParentUnionId
    ) {
      last.push(b);
    } else {
      units.push([b]);
    }
  }
  return units;
}

/** Positions (dans la rangée voisine) des blocs reliés à cette unité. */
function unitNeighborPositions(
  unit: RowBlock[],
  neighborsOf: Map<string, { blockId: string }[]>,
  positionIndex: Map<string, number>
): number[] {
  const out: number[] = [];
  for (const b of unit) {
    for (const nb of neighborsOf.get(b.id) ?? []) {
      const p = positionIndex.get(nb.blockId);
      if (p !== undefined) out.push(p);
    }
  }
  return out;
}

/** Nombre de croisements entre deux ensembles d'arêtes vers une même
 * rangée voisine, sachant que `leftPositions` est actuellement à gauche de
 * `rightPositions` : une paire (l, r) se croise si l > r. */
function countCrossingPairs(leftPositions: number[], rightPositions: number[]): number {
  let count = 0;
  for (const l of leftPositions) for (const r of rightPositions) if (l > r) count++;
  return count;
}

function transposeRefine(
  rows: RowBlock[][],
  incoming: Map<string, { blockId: string }[]>,
  outgoing: Map<string, { blockId: string }[]>,
  maxPasses = 16
) {
  function indexMap(row: RowBlock[]): Map<string, number> {
    const m = new Map<string, number>();
    row.forEach((b, i) => m.set(b.id, i));
    return m;
  }
  for (let pass = 0; pass < maxPasses; pass++) {
    let improved = false;
    for (let r = 0; r < rows.length; r++) {
      const upIndex = r > 0 ? indexMap(rows[r - 1]) : new Map<string, number>();
      const downIndex =
        r < rows.length - 1 ? indexMap(rows[r + 1]) : new Map<string, number>();
      const units = getSuperUnits(rows[r]);

      for (let i = 0; i < units.length - 1; i++) {
        const left = units[i];
        const right = units[i + 1];
        const leftUp = unitNeighborPositions(left, incoming, upIndex);
        const rightUp = unitNeighborPositions(right, incoming, upIndex);
        const leftDown = unitNeighborPositions(left, outgoing, downIndex);
        const rightDown = unitNeighborPositions(right, outgoing, downIndex);

        const current =
          countCrossingPairs(leftUp, rightUp) + countCrossingPairs(leftDown, rightDown);
        const swapped =
          countCrossingPairs(rightUp, leftUp) + countCrossingPairs(rightDown, leftDown);

        if (swapped < current) {
          units[i] = right;
          units[i + 1] = left;
          improved = true;
        }
      }

      rows[r] = units.flat();
    }
    if (!improved) break;
  }
}
