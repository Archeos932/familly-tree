import type { RoutedEdge } from "../../layout/types";
import { pointsToRoundedPath } from "./edgePath";

export interface EdgeLayerProps {
  edges: RoutedEdge[];
  /** id de la personne actuellement survolée/sélectionnée, pour mettre en
   * évidence ses liens directs (conjoint·e, parents, enfants) et aider à
   * démêler visuellement un arbre chargé. */
  activePersonId?: string | null;
  /** unions de la personne active (les siennes + son union parentale). */
  activeUnionIds?: Set<string>;
  /** clés `unionId::personId` des tronçons appartenant au chemin de
   * parenté actuellement mis en évidence (cf. Canvas.tsx). */
  pathEdgeKeys?: Set<string>;
}

function isEdgeActive(
  edge: RoutedEdge,
  activePersonId: string | null | undefined,
  activeUnionIds: Set<string> | undefined
): boolean {
  if (activePersonId && edge.personId === activePersonId) return true;
  if (edge.unionId && activeUnionIds?.has(edge.unionId)) return true;
  return false;
}

function isEdgeOnPath(edge: RoutedEdge, pathEdgeKeys: Set<string> | undefined): boolean {
  if (!pathEdgeKeys || !edge.unionId || !edge.personId) return false;
  return pathEdgeKeys.has(`${edge.unionId}::${edge.personId}`);
}

export function EdgeLayer({ edges, activePersonId, activeUnionIds, pathEdgeKeys }: EdgeLayerProps) {
  const hasActive = !!activePersonId || !!(activeUnionIds && activeUnionIds.size > 0);
  const hasPath = !!pathEdgeKeys && pathEdgeKeys.size > 0;
  // les liens actifs / sur le chemin sont redessinés dans des passages
  // suivants pour toujours apparaître au-dessus des autres (superposition
  // d'arêtes fréquente dans un arbre dense) ; le chemin passe en dernier
  // (au-dessus de tout) puisque c'est la mise en évidence la plus
  // intentionnelle (déclenchée explicitement par l'utilisateur).
  const dimmed: RoutedEdge[] = [];
  const active: RoutedEdge[] = [];
  const onPath: RoutedEdge[] = [];
  for (const edge of edges) {
    if (isEdgeOnPath(edge, pathEdgeKeys)) onPath.push(edge);
    else if (hasActive && isEdgeActive(edge, activePersonId, activeUnionIds)) active.push(edge);
    else dimmed.push(edge);
  }

  return (
    <g className={`edge-layer${hasActive ? " has-active" : ""}${hasPath ? " has-path" : ""}`} aria-hidden="true">
      {dimmed.map((edge) => (
        <path
          key={edge.id}
          className={`edge-path${edge.dashed ? " dashed" : ""}`}
          d={pointsToRoundedPath(edge.points)}
        />
      ))}
      {active.map((edge) => (
        <path
          key={edge.id}
          className={`edge-path active${edge.dashed ? " dashed" : ""}`}
          d={pointsToRoundedPath(edge.points)}
        />
      ))}
      {onPath.map((edge) => (
        <path
          key={edge.id}
          className={`edge-path on-path${edge.dashed ? " dashed" : ""}`}
          d={pointsToRoundedPath(edge.points)}
        />
      ))}
    </g>
  );
}
