import type { RoutedEdge, TreeGraph } from "./types";
import type { GenerationResult } from "./generations";
import type { HopEdge } from "./virtualNodes";
import type { CoordinatesResult } from "./coordinates";

interface Box {
  x: number;
  y: number; // centre vertical
  width: number;
  height: number;
}

function boxOf(
  id: string,
  coords: CoordinatesResult
): Box | undefined {
  const n = coords.nodes.get(id);
  if (!n) return undefined;
  const rowY = coords.rowY[n.generation];
  const rowH = coords.rowHeights[n.generation];
  return { x: n.x, y: rowY + rowH / 2, width: n.width, height: n.height };
}

/**
 * Passe 4 : routage orthogonal des arêtes, avec allocation de canaux
 * horizontaux par intervalle pour que deux liens parallèles ne se
 * superposent jamais dans un même "gap" inter-rangée.
 */
export function routeEdges(
  graph: TreeGraph,
  gens: GenerationResult,
  hopEdges: HopEdge[],
  coords: CoordinatesResult,
  channelSpacing = 28
): RoutedEdge[] {
  const edges: RoutedEdge[] = [];

  // --- arêtes de couple (partenaire -> union) ---
  for (const union of graph.unions) {
    const ub = boxOf(union.id, coords);
    if (!ub) continue;
    for (const partnerId of union.partenaires) {
      const pb = boxOf(partnerId, coords);
      if (!pb) continue;
      edges.push({
        id: `partner:${union.id}:${partnerId}`,
        kind: "partner",
        unionId: union.id,
        personId: partnerId,
        dashed: union.type === "divorce",
        points: [
          { x: pb.x, y: pb.y },
          { x: ub.x, y: ub.y },
        ],
      });
    }
  }

  // --- regroupement des hop edges par (rangée source, fromId) pour
  // l'allocation de canaux ---
  type Group = {
    fromId: string;
    row: number;
    fromBox: Box;
    children: { toId: string; toBox: Box; unionId: string; childId: string }[];
  };
  const groupsByRow = new Map<number, Group[]>();
  const groupIndex = new Map<string, Group>();

  for (const edge of hopEdges) {
    const fromBox = boxOf(edge.fromId, coords);
    const toBox = boxOf(edge.toId, coords);
    if (!fromBox || !toBox) continue;
    const fromNode = coords.nodes.get(edge.fromId)!;
    const key = fromNode.generation + "::" + edge.fromId;
    let group = groupIndex.get(key);
    if (!group) {
      group = { fromId: edge.fromId, row: fromNode.generation, fromBox, children: [] };
      groupIndex.set(key, group);
      if (!groupsByRow.has(fromNode.generation))
        groupsByRow.set(fromNode.generation, []);
      groupsByRow.get(fromNode.generation)!.push(group);
    }
    group.children.push({
      toId: edge.toId,
      toBox,
      unionId: edge.unionId,
      childId: edge.childId,
    });
  }

  for (const [row, groups] of groupsByRow) {
    // bas réel de la rangée (bord inférieur de la carte/du nœud le plus
    // haut de cette rangée) — ne dépend pas de la hauteur d'un groupe en
    // particulier, sinon le trait démarrerait à l'intérieur d'un nœud plus
    // grand que celui utilisé pour le calcul (ex : union mêlée à un nœud
    // virtuel, beaucoup plus petit).
    const rowBottom = coords.rowY[row] + coords.rowHeights[row];
    const nextRowTop = coords.rowY[row + 1];

    interface Span {
      group: Group;
      min: number;
      max: number;
    }
    const spans: Span[] = groups.map((g) => {
      const xs = [g.fromBox.x, ...g.children.map((c) => c.toBox.x)];
      return { group: g, min: Math.min(...xs), max: Math.max(...xs) };
    });
    spans.sort((a, b) => a.min - b.min);

    const channelEnds: number[] = []; // fin (max x) du dernier span assigné à ce canal
    const channelOf = new Map<Group, number>();
    for (const span of spans) {
      let assigned = -1;
      for (let c = 0; c < channelEnds.length; c++) {
        if (channelEnds[c] < span.min - 1) {
          assigned = c;
          break;
        }
      }
      if (assigned === -1) {
        assigned = channelEnds.length;
        channelEnds.push(span.max);
      } else {
        channelEnds[assigned] = span.max;
      }
      channelOf.set(span.group, assigned);
    }

    const maxChannels = Math.max(1, channelEnds.length);
    const available = Math.max(nextRowTop - rowBottom, channelSpacing);
    // Le tronc commun doit d'abord descendre nettement avant de se séparer
    // (sinon la séparation en plusieurs branches est à peine visible, collée
    // aux parents) : on le place vers le milieu de l'espace entre les deux
    // rangées, et — s'il y a plusieurs troncs à répartir sur des canaux
    // distincts pour éviter qu'ils ne se chevauchent horizontalement — on
    // les étage symétriquement autour de ce milieu.
    const midY = rowBottom + available * 0.5;
    const channelGap = Math.min(
      channelSpacing,
      (available * 0.8) / maxChannels
    );
    const channelsStartY = midY - (channelGap * (maxChannels - 1)) / 2;

    for (const group of groups) {
      const channel = channelOf.get(group) ?? 0;
      const trunkY = channelsStartY + channel * channelGap;
      const fromX = group.fromBox.x;
      for (const child of group.children) {
        const childTop = child.toBox.y - child.toBox.height / 2;
        const points =
          Math.abs(fromX - child.toBox.x) < 0.5
            ? [
                { x: fromX, y: rowBottom },
                { x: fromX, y: childTop },
              ]
            : [
                { x: fromX, y: rowBottom },
                { x: fromX, y: trunkY },
                { x: child.toBox.x, y: trunkY },
                { x: child.toBox.x, y: childTop },
              ];
        edges.push({
          id: `child:${child.unionId}:${child.childId}:${group.fromId}`,
          kind: "union-child",
          unionId: child.unionId,
          personId: child.childId,
          dashed: false,
          points,
        });
      }
    }
  }

  // --- arêtes coupées (consanguinité) : tracées en pointillé directement
  // entre l'union et l'enfant, en contournant par le côté pour rester
  // lisibles même si elles remontent des générations. ---
  for (const cut of gens.cutBackEdges) {
    const ub = boxOf(cut.unionId, coords);
    const cb = boxOf(cut.childId, coords);
    if (!ub || !cb) continue;
    const sideX = Math.max(ub.x, cb.x) + Math.max(ub.width, cb.width) / 2 + 60;
    edges.push({
      id: `back:${cut.unionId}:${cut.childId}`,
      kind: "consanguine-back",
      unionId: cut.unionId,
      personId: cut.childId,
      dashed: true,
      points: [
        { x: ub.x, y: ub.y },
        { x: sideX, y: ub.y },
        { x: sideX, y: cb.y },
        { x: cb.x, y: cb.y },
      ],
    });
  }

  return edges;
}
