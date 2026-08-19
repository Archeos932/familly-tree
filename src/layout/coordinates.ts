import type { LayoutOptions, TreeGraph } from "./types";
import type { GenerationResult } from "./generations";
import type { HopEdge, VirtualNodeInfo } from "./virtualNodes";
import type { OrderingResult, RowBlock } from "./ordering";
import { computeSubtreeWeights } from "./subtreeWeight";

interface NodeBox {
  id: string;
  kind: "person" | "union" | "virtual";
  width: number;
  height: number;
  x: number; // centre
  generation: number;
}

const DEFAULTS = {
  blockSpacing: 56,
  intraBlockSpacing: 22,
  rowHeight: 210,
  unionNodeSize: 22,
  barycenterIterations: 6,
} satisfies Partial<LayoutOptions>;

export interface CoordinatesResult {
  nodes: Map<string, NodeBox>;
  rowHeights: number[]; // hauteur de carte max par rangée
  rowY: number[]; // y du haut de chaque rangée
}

export function computeCoordinates(
  graph: TreeGraph,
  gens: GenerationResult,
  ordering: OrderingResult,
  virtualNodes: VirtualNodeInfo[],
  hopEdges: HopEdge[],
  options: LayoutOptions
): CoordinatesResult {
  const baseBlockSpacing = options.blockSpacing ?? DEFAULTS.blockSpacing;
  const intraBlockSpacing =
    options.intraBlockSpacing ?? DEFAULTS.intraBlockSpacing;
  const rowHeight = options.rowHeight ?? DEFAULTS.rowHeight;
  const unionNodeSize = options.unionNodeSize ?? DEFAULTS.unionNodeSize;
  const iterations =
    options.barycenterIterations ?? DEFAULTS.barycenterIterations;

  const virtualById = new Map(virtualNodes.map((v) => [v.id, v]));
  const nodes = new Map<string, NodeBox>();

  // Poids (nombre de descendants) de chaque union, pour réserver plus
  // d'espace horizontal autour des branches les plus lourdes : deux
  // couples voisins n'ont pas à être espacés pareil si l'un n'a pas
  // d'enfant et l'autre en a quarante en dessous. On ne touche pas à la
  // règle "même rangée pour les deux partenaires" — seul l'espacement
  // change, pas l'alignement des générations.
  const { unionWeight } = computeSubtreeWeights(graph, gens.cutBackEdges);
  const WEIGHT_MARGIN_FACTOR = 4;
  const blockWeight = new Map<string, number>();
  for (const row of ordering.rows) {
    for (const block of row) {
      let w = 0;
      for (const id of block.order) w += unionWeight.get(id) ?? 0;
      blockWeight.set(block.id, w);
    }
  }
  /** Espace à réserver entre deux blocs voisins : la base configurée, plus
   * une marge croissant avec la taille (racine carrée, pour ne pas faire
   * exploser l'espacement sur un très gros arbre) de la branche la plus
   * lourde des deux. */
  function gapBetween(a: RowBlock | undefined, b: RowBlock | undefined): number {
    const wa = a ? blockWeight.get(a.id) ?? 0 : 0;
    const wb = b ? blockWeight.get(b.id) ?? 0 : 0;
    return baseBlockSpacing + WEIGHT_MARGIN_FACTOR * Math.sqrt(Math.max(wa, wb));
  }

  function sizeOf(id: string): { width: number; height: number } {
    if (virtualById.has(id)) return { width: 2, height: 2 };
    const personSize = graph.persons.find((p) => p.id === id);
    if (personSize) return options.getCardSize(id);
    return { width: unionNodeSize, height: unionNodeSize };
  }
  function kindOf(id: string): "person" | "union" | "virtual" {
    if (virtualById.has(id)) return "virtual";
    if (graph.persons.some((p) => p.id === id)) return "person";
    return "union";
  }

  // largeur naturelle + offsets internes rigides par bloc
  const blockWidth = new Map<string, number>();
  const blockMemberOffset = new Map<string, Map<string, number>>(); // blockId -> nodeId -> offset depuis le bord gauche du bloc

  for (const row of ordering.rows) {
    for (const block of row) {
      let cursor = 0;
      const offsets = new Map<string, number>();
      block.order.forEach((id, i) => {
        const size = sizeOf(id);
        nodes.set(id, {
          id,
          kind: kindOf(id),
          width: size.width,
          height: size.height,
          x: 0,
          generation: block.generation,
        });
        offsets.set(id, cursor + size.width / 2);
        cursor += size.width;
        if (i < block.order.length - 1) cursor += intraBlockSpacing;
      });
      blockWidth.set(block.id, cursor);
      blockMemberOffset.set(block.id, offsets);
    }
  }

  const blockX = new Map<string, number>(); // bord gauche du bloc

  function packRow(row: RowBlock[]) {
    let cursor = 0;
    let prev: RowBlock | undefined;
    for (const block of row) {
      if (prev) cursor += gapBetween(prev, block);
      blockX.set(block.id, cursor);
      cursor += blockWidth.get(block.id) ?? 0;
      prev = block;
    }
  }
  // pack initial pour toutes les rangées afin d'avoir une position de
  // référence avant les passes d'alignement
  for (const row of ordering.rows) packRow(row);

  function applyBlockX(block: RowBlock) {
    const left = blockX.get(block.id) ?? 0;
    const offsets = blockMemberOffset.get(block.id)!;
    for (const id of block.order) {
      const box = nodes.get(id)!;
      box.x = left + offsets.get(id)!;
    }
  }
  for (const row of ordering.rows) for (const b of row) applyBlockX(b);

  // connexions nœud -> [nœuds adjacents dans la rangée du dessus / dessous]
  const upNeighbors = new Map<string, string[]>(); // childNodeId -> [parentNodeId]
  const downNeighbors = new Map<string, string[]>(); // parentNodeId -> [childNodeId]
  for (const edge of hopEdges) {
    if (!upNeighbors.has(edge.toId)) upNeighbors.set(edge.toId, []);
    upNeighbors.get(edge.toId)!.push(edge.fromId);
    if (!downNeighbors.has(edge.fromId)) downNeighbors.set(edge.fromId, []);
    downNeighbors.get(edge.fromId)!.push(edge.toId);
  }

  function resolveRowWithClusters(
    row: RowBlock[],
    targetOf: (block: RowBlock) => number | undefined
  ) {
    if (row.length === 0) return;
    const targets = row.map((b) => targetOf(b));
    // regrouper les blocs consécutifs ayant (approximativement) la même
    // cible en "clusters" centrés sur cette cible (ex : fratrie sous une
    // même union).
    const EPS = 0.5;
    type Cluster = { blocks: RowBlock[]; target: number | null };
    const clusters: Cluster[] = [];
    row.forEach((b, i) => {
      const t = targets[i] ?? null;
      const last = clusters[clusters.length - 1];
      if (
        last &&
        last.target !== null &&
        t !== null &&
        Math.abs(last.target - t) < EPS
      ) {
        last.blocks.push(b);
      } else {
        clusters.push({ blocks: [b], target: t });
      }
    });

    let prevRight = -Infinity;
    let prevBlock: RowBlock | undefined;
    for (const cluster of clusters) {
      const widths = cluster.blocks.map((b) => blockWidth.get(b.id) ?? 0);
      const innerGaps = cluster.blocks
        .slice(1)
        .map((b, i) => gapBetween(cluster.blocks[i], b));
      const totalWidth =
        widths.reduce((a, c) => a + c, 0) + innerGaps.reduce((a, c) => a + c, 0);
      const fallback =
        (blockX.get(cluster.blocks[0].id) ?? 0) + totalWidth / 2;
      const center = cluster.target ?? fallback;
      let left = center - totalWidth / 2;
      const leadGap = gapBetween(prevBlock, cluster.blocks[0]);
      if (prevRight !== -Infinity && left < prevRight + leadGap) {
        left = prevRight + leadGap;
      }
      let cursor = left;
      for (let i = 0; i < cluster.blocks.length; i++) {
        blockX.set(cluster.blocks[i].id, cursor);
        cursor += widths[i] + (innerGaps[i] ?? 0);
      }
      prevRight = cursor; // bord droit exact du dernier bloc du cluster
      prevBlock = cluster.blocks[cluster.blocks.length - 1];
    }
    for (const b of row) applyBlockX(b);
  }

  function avgX(ids: string[]): number | undefined {
    const xs = ids.map((id) => nodes.get(id)?.x).filter((v): v is number => v !== undefined);
    if (xs.length === 0) return undefined;
    return xs.reduce((a, c) => a + c, 0) / xs.length;
  }

  // Un bloc dont un membre s'est marié "en dehors" (mariage croisé entre
  // deux familles, cousins…) a deux tirages différents vers la rangée du
  // dessus : celui de ses propres parents, et celui des parents de son/sa
  // conjoint·e. Les traiter à poids égal éloignerait systématiquement le
  // bloc de sa fratrie d'origine. On privilégie donc le lien vers
  // `primaryParentUnionId` (celui qui définit son groupe de fratrie) — le
  // lien vers la belle-famille reste pris en compte, mais pèse moins ; il
  // devra simplement voyager un peu plus loin pour rejoindre son union,
  // ce qui est préférable à décrocher toute la fratrie de ses parents.
  const PRIMARY_PARENT_WEIGHT = 8;
  function weightedUpTarget(block: RowBlock): number | undefined {
    const weighted: { x: number; w: number }[] = [];
    for (const id of block.order) {
      const ups = upNeighbors.get(id) ?? [];
      const x = avgX(ups);
      if (x === undefined) continue;
      const isPrimary =
        !!block.primaryParentUnionId && ups.includes(block.primaryParentUnionId);
      weighted.push({ x, w: isPrimary ? PRIMARY_PARENT_WEIGHT : 1 });
    }
    if (weighted.length === 0) return undefined;
    const totalW = weighted.reduce((a, c) => a + c.w, 0);
    return weighted.reduce((a, c) => a + c.x * c.w, 0) / totalW;
  }

  for (let iter = 0; iter < iterations; iter++) {
    for (let r = 1; r < ordering.rows.length; r++) {
      const row = ordering.rows[r];
      resolveRowWithClusters(row, weightedUpTarget);
    }
    for (let r = ordering.rows.length - 2; r >= 0; r--) {
      const row = ordering.rows[r];
      resolveRowWithClusters(row, (block) => {
        const memberTargets = block.order
          .map((id) => avgX(downNeighbors.get(id) ?? []))
          .filter((v): v is number => v !== undefined);
        if (memberTargets.length === 0) return undefined;
        return memberTargets.reduce((a, c) => a + c, 0) / memberTargets.length;
      });
    }
  }

  // Passe finale, du haut vers le bas : le trait qui part d'une union doit
  // toujours partir du milieu exact des deux partenaires, puis se séparer
  // en autant de branches qu'il y a d'enfants. On centre donc chaque union
  // entre ses partenaires, PUIS on recentre la rangée suivante (les
  // enfants) exactement sous cette union désormais fixe, avant de
  // descendre d'une rangée — sinon un enfant unique se retrouve légèrement
  // décalé par rapport au milieu de ses parents (trait en "baïonnette" au
  // lieu d'une ligne droite), et une fratrie n'est plus centrée sous la
  // branche commune.
  const unionsById = new Map(graph.unions.map((u) => [u.id, u]));
  function recenterUnionsInRow(row: RowBlock[]) {
    for (const block of row) {
      for (const id of block.order) {
        const union = unionsById.get(id);
        if (!union || union.partenaires.length !== 2) continue;
        const [a, b] = union.partenaires;
        const ax = nodes.get(a)?.x;
        const bx = nodes.get(b)?.x;
        const box = nodes.get(id);
        if (ax !== undefined && bx !== undefined && box) {
          box.x = (ax + bx) / 2;
        }
      }
    }
  }
  for (let r = 0; r < ordering.rows.length; r++) {
    const row = ordering.rows[r];
    if (r > 0) {
      resolveRowWithClusters(row, weightedUpTarget);
    }
    recenterUnionsInRow(row);
  }

  // une dernière passe de résolution de collisions (au cas où le centrage
  // des unions aurait légèrement décalé un bloc) — on ne fait bouger que le
  // strict nécessaire, en gardant l'ordre des blocs.
  for (const row of ordering.rows) {
    let prevRight = -Infinity;
    let prevBlock: RowBlock | undefined;
    for (const block of row) {
      const offsets = blockMemberOffset.get(block.id)!;
      const width = blockWidth.get(block.id) ?? 0;
      // recalcule le bord gauche du bloc à partir de la position actuelle
      // de son premier membre pour rester cohérent après le centrage union
      const firstId = block.order[0];
      let left = (nodes.get(firstId)?.x ?? 0) - offsets.get(firstId)!;
      const gap = gapBetween(prevBlock, block);
      if (prevRight !== -Infinity && left < prevRight + gap) {
        left = prevRight + gap;
      }
      blockX.set(block.id, left);
      applyBlockX(block);
      prevRight = left + width;
      prevBlock = block;
    }
  }

  // hauteurs de rangée et positions Y
  const rowHeights: number[] = ordering.rows.map((row) => {
    let max = 40;
    for (const block of row)
      for (const id of block.order) {
        const box = nodes.get(id);
        if (box) max = Math.max(max, box.height);
      }
    return max;
  });
  const rowY: number[] = [];
  let cursorY = 0;
  for (let r = 0; r < ordering.rows.length; r++) {
    rowY.push(cursorY);
    cursorY += rowHeights[r] + rowHeight;
  }

  return { nodes, rowHeights, rowY };
}
