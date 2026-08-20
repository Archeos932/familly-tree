import type { Person, Union } from "../types/model";

export interface CardSize {
  width: number;
  height: number;
}

export interface LayoutOptions {
  /** Mesure réelle (ou estimée) de la carte d'une personne. */
  getCardSize: (personId: string) => CardSize;
  /** Espacement horizontal entre deux blocs familiaux distincts. */
  blockSpacing?: number;
  /** Espacement horizontal entre nœuds à l'intérieur d'un même bloc (couple). */
  intraBlockSpacing?: number;
  /** Distance verticale entre deux générations. */
  rowHeight?: number;
  /** Taille du nœud Union (losange). */
  unionNodeSize?: number;
  /** Nombre d'itérations de barycentre pour la minimisation des croisements. */
  barycenterIterations?: number;
  /** Graine aléatoire pour perturber légèrement les départages de barycentre
   * lors de l'ordonnancement (cf. ordering.ts). Absente = comportement
   * déterministe habituel (même arbre -> même agencement, à chaque rendu).
   * Fournie uniquement lors d'une recherche multi-essais ("Réorganiser"), pour
   * explorer d'autres agencements possibles et garder le meilleur trouvé. */
  orderingSeed?: number;
  /** Écart moyen (années) supposé entre deux générations, utilisé pour
   * estimer combien de générations non renseignées manquent au-dessus d'une
   * branche peu documentée (cf. generations.ts). */
  avgGenerationGapYears?: number;
}

export type NodeKind = "person" | "union" | "virtual";

export interface LayoutNode {
  id: string;
  kind: NodeKind;
  generation: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Pour un nœud virtuel : l'id de l'union "traversante" qu'il représente. */
  passThroughUnionId?: string;
  isTwinGroupStart?: boolean;
}

export type EdgeKind =
  | "partner"
  | "union-child"
  | "consanguine-back";

export interface Point {
  x: number;
  y: number;
}

export interface RoutedEdge {
  id: string;
  kind: EdgeKind;
  unionId?: string;
  personId?: string;
  points: Point[];
  dashed: boolean;
}

export interface LayoutResult {
  nodes: LayoutNode[];
  edges: RoutedEdge[];
  width: number;
  height: number;
  generationCount: number;
  /** Arêtes de filiation formant un cycle (mariage consanguin) détectées et coupées. */
  cutBackEdges: { unionId: string; childId: string }[];
  /** Nombre exact de croisements résiduels entre traits union→enfant dans
   * l'agencement retenu (0 = arbre entièrement démêlé). */
  crossingCount: number;
}

export interface TreeGraph {
  persons: Person[];
  unions: Union[];
}
