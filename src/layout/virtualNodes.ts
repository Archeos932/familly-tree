import type { TreeGraph } from "./types";
import type { GenerationResult } from "./generations";

export interface HopEdge {
  /** id de nœud "logique" (personId, unionId, ou id virtuel) */
  fromId: string;
  fromKind: "union" | "virtual";
  toId: string;
  toKind: "child" | "virtual";
  unionId: string;
  childId: string;
}

export interface VirtualNodeInfo {
  id: string;
  generation: number;
  unionId: string;
  childId: string;
}

export interface VirtualNodesResult {
  /** nœuds virtuels à insérer sur les rangées traversées par un lien
   * union -> enfant lorsque le conjoint "tire" l'union vers une génération
   * plus profonde que celle de l'enfant naturel. */
  virtualNodes: VirtualNodeInfo[];
  /** arêtes "saut par saut" (union -> virtuel -> ... -> enfant) à utiliser
   * pour l'ordonnancement et le calcul des coordonnées, à la place du lien
   * direct lorsque des nœuds virtuels existent. */
  hopEdges: HopEdge[];
}

/**
 * Repère les liens union -> enfant qui traversent plus d'une rangée (parce
 * que l'union a été forcée à une génération plus profonde par le conjoint,
 * cf. contrainte "les deux partenaires d'une union sont toujours sur la
 * même rangée") et insère un nœud virtuel sur chaque rangée intermédiaire.
 */
export function computeVirtualNodes(
  graph: TreeGraph,
  gens: GenerationResult
): VirtualNodesResult {
  const virtualNodes: VirtualNodeInfo[] = [];
  const hopEdges: HopEdge[] = [];
  const cutSet = new Set(
    gens.cutBackEdges.map((e) => e.unionId + "::" + e.childId)
  );

  for (const union of graph.unions) {
    const unionGen = gens.unionGeneration.get(union.id) ?? 0;
    for (const enfant of union.enfants) {
      if (cutSet.has(union.id + "::" + enfant.personId)) continue;
      const childGen = gens.personGeneration.get(enfant.personId) ?? 0;
      const span = childGen - unionGen;
      if (span <= 1) {
        hopEdges.push({
          fromId: union.id,
          fromKind: "union",
          toId: enfant.personId,
          toKind: "child",
          unionId: union.id,
          childId: enfant.personId,
        });
        continue;
      }
      // span > 1 : insérer des nœuds virtuels sur les rangées
      // unionGen+1 .. childGen-1
      let prevId = union.id;
      let prevKind: "union" | "virtual" = "union";
      for (let row = unionGen + 1; row < childGen; row++) {
        const vId = `virtual:${union.id}:${enfant.personId}:${row}`;
        virtualNodes.push({
          id: vId,
          generation: row,
          unionId: union.id,
          childId: enfant.personId,
        });
        hopEdges.push({
          fromId: prevId,
          fromKind: prevKind,
          toId: vId,
          toKind: "virtual",
          unionId: union.id,
          childId: enfant.personId,
        });
        prevId = vId;
        prevKind = "virtual";
      }
      hopEdges.push({
        fromId: prevId,
        fromKind: prevKind,
        toId: enfant.personId,
        toKind: "child",
        unionId: union.id,
        childId: enfant.personId,
      });
    }
  }

  return { virtualNodes, hopEdges };
}
