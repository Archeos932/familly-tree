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

export function EdgeLayer({ edges, activePersonId, activeUnionIds }: EdgeLayerProps) {
  const hasActive = !!activePersonId || !!(activeUnionIds && activeUnionIds.size > 0);
  // les liens actifs sont redessinés dans un second passage pour toujours
  // apparaître au-dessus des autres (superposition d'arêtes fréquente dans
  // un arbre dense).
  const dimmed: RoutedEdge[] = [];
  const active: RoutedEdge[] = [];
  for (const edge of edges) {
    if (hasActive && isEdgeActive(edge, activePersonId, activeUnionIds)) active.push(edge);
    else dimmed.push(edge);
  }

  return (
    <g className={`edge-layer${hasActive ? " has-active" : ""}`} aria-hidden="true">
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
    </g>
  );
}
