import { computeLayout, computeBestLayout } from "../layout/engine";
import type { TreeGraph, CardSize } from "../layout/types";

export interface LayoutWorkerRequest {
  requestId: number;
  graph: TreeGraph;
  sizes: [string, CardSize][];
  /** > 1 : lance `computeBestLayout` (plusieurs essais, garde le meilleur) au
   * lieu d'un simple `computeLayout` — utilisé par le bouton Réorganiser sur
   * les grands arbres, pour ne pas bloquer le thread principal. */
  attempts?: number;
}

export interface LayoutWorkerResponse {
  requestId: number;
  result: ReturnType<typeof computeLayout>;
}

self.onmessage = (ev: MessageEvent<LayoutWorkerRequest>) => {
  const { requestId, graph, sizes, attempts } = ev.data;
  const sizeMap = new Map(sizes);
  const fallback: CardSize = { width: 160, height: 76 };
  const options = { getCardSize: (id: string) => sizeMap.get(id) ?? fallback };
  const result =
    attempts && attempts > 1
      ? computeBestLayout(graph, options, attempts)
      : computeLayout(graph, options);
  const response: LayoutWorkerResponse = { requestId, result };
  (self as unknown as Worker).postMessage(response);
};
