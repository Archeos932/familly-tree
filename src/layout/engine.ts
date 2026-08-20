import type { LayoutNode, LayoutOptions, LayoutResult, TreeGraph } from "./types";
import { assignGenerations } from "./generations";
import { computeVirtualNodes } from "./virtualNodes";
import { buildOrdering } from "./ordering";
import { computeCoordinates } from "./coordinates";
import { routeEdges } from "./routing";

export { type CardSize, type LayoutOptions, type LayoutResult, type LayoutNode, type RoutedEdge, type TreeGraph } from "./types";

/**
 * Point d'entrée du moteur de layout : graphe généalogique -> positions.
 * Module pur (aucune dépendance DOM), donc testable indépendamment du
 * rendu. Les 4 passes décrites dans la spec sont exécutées dans l'ordre :
 *   1. génération (generations.ts, + virtualNodes.ts pour les rangées
 *      traversées par un mariage inter-générationnel)
 *   2. ordonnancement intra-rangée (ordering.ts)
 *   3. coordonnées X / Y (coordinates.ts)
 *   4. routage orthogonal des arêtes (routing.ts)
 */
export function computeLayout(
  graph: TreeGraph,
  options: LayoutOptions
): LayoutResult {
  const gens = assignGenerations(graph, { avgGenerationGapYears: options.avgGenerationGapYears });
  const { virtualNodes, hopEdges } = computeVirtualNodes(graph, gens);
  const ordering = buildOrdering(
    graph,
    gens,
    virtualNodes,
    hopEdges,
    options.barycenterIterations,
    options.orderingSeed
  );
  const coords = computeCoordinates(graph, gens, ordering, virtualNodes, hopEdges, options);
  const routedEdges = routeEdges(graph, gens, hopEdges, coords);

  const nodes: LayoutNode[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const virtualGenById = new Map(virtualNodes.map((v) => [v.id, v]));

  for (const [id, box] of coords.nodes) {
    const rowY = coords.rowY[box.generation];
    const rowH = coords.rowHeights[box.generation];
    const y = rowY + rowH / 2;
    nodes.push({
      id,
      kind: box.kind,
      generation: box.generation,
      x: box.x,
      y,
      width: box.width,
      height: box.height,
      passThroughUnionId: virtualGenById.get(id)?.unionId,
    });
    minX = Math.min(minX, box.x - box.width / 2);
    maxX = Math.max(maxX, box.x + box.width / 2);
    minY = Math.min(minY, y - box.height / 2);
    maxY = Math.max(maxY, y + box.height / 2);
  }

  if (!isFinite(minX)) {
    minX = 0;
    maxX = 0;
    minY = 0;
    maxY = 0;
  }

  return {
    nodes,
    edges: routedEdges,
    width: maxX - minX,
    height: maxY - minY,
    generationCount: gens.generationCount,
    cutBackEdges: gens.cutBackEdges,
    crossingCount: ordering.crossingCount,
  };
}

/**
 * Variante "essaie plus fort" de `computeLayout`, utilisée par le bouton
 * ⤾ Réorganiser : le tri par barycentre peut rester bloqué sur un optimum
 * local (deux blocs à barycentre quasi identique, départagés toujours de la
 * même façon) que la passe de transposition ne peut pas franchir puisqu'elle
 * n'accepte que des échanges strictement améliorants. On relance donc
 * l'ordonnancement complet plusieurs fois avec une graine différente à
 * chaque essai (léger bruit sur les départages, cf. `orderingSeed` dans
 * ordering.ts), et on garde le meilleur résultat obtenu (le moins de
 * croisements, puis le plus compact en cas d'égalité) — jamais pire que
 * l'agencement déterministe habituel, potentiellement meilleur.
 */
export function computeBestLayout(
  graph: TreeGraph,
  options: LayoutOptions,
  attempts = 8
): LayoutResult {
  let best: LayoutResult | null = null;
  for (let i = 0; i < attempts; i++) {
    const candidate = computeLayout(graph, { ...options, orderingSeed: i + 1 });
    if (
      !best ||
      candidate.crossingCount < best.crossingCount ||
      (candidate.crossingCount === best.crossingCount && candidate.width < best.width)
    ) {
      best = candidate;
    }
    if (best.crossingCount === 0) break;
  }
  return best!;
}
