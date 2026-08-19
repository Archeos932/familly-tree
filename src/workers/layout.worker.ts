import { computeLayout } from "../layout/engine";
import type { TreeGraph, CardSize } from "../layout/types";

export interface LayoutWorkerRequest {
  requestId: number;
  graph: TreeGraph;
  sizes: [string, CardSize][];
}

export interface LayoutWorkerResponse {
  requestId: number;
  result: ReturnType<typeof computeLayout>;
}

self.onmessage = (ev: MessageEvent<LayoutWorkerRequest>) => {
  const { requestId, graph, sizes } = ev.data;
  const sizeMap = new Map(sizes);
  const fallback: CardSize = { width: 160, height: 76 };
  const result = computeLayout(graph, {
    getCardSize: (id) => sizeMap.get(id) ?? fallback,
  });
  const response: LayoutWorkerResponse = { requestId, result };
  (self as unknown as Worker).postMessage(response);
};
