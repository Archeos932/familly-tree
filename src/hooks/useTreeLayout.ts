import { useCallback, useEffect, useRef, useState } from "react";
import type { TreeGraph, LayoutResult } from "../layout/types";
import { computeLayout, computeBestLayout } from "../layout/engine";
import { buildCardSizeMap } from "../layout/cardSize";

const WORKER_THRESHOLD = 150;

let worker: Worker | null = null;
let requestCounter = 0;
const pending = new Map<number, (result: LayoutResult) => void>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("../workers/layout.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (ev: MessageEvent<{ requestId: number; result: LayoutResult }>) => {
      const resolve = pending.get(ev.data.requestId);
      if (resolve) {
        resolve(ev.data.result);
        pending.delete(ev.data.requestId);
      }
    };
  }
  return worker;
}

function computeInWorker(
  graph: TreeGraph,
  sizes: [string, { width: number; height: number }][],
  attempts?: number
): Promise<LayoutResult> {
  const requestId = ++requestCounter;
  return new Promise((resolve) => {
    pending.set(requestId, resolve);
    getWorker().postMessage({ requestId, graph, sizes, attempts });
  });
}

/** Nombre d'essais multi-départ pour le bouton Réorganiser : plus l'arbre est
 * grand, moins on peut se permettre de refaire tourner l'algorithme (chaque
 * essai recalcule tout l'agencement), pour rester réactif. */
function reoptimizeAttemptsFor(personCount: number): number {
  if (personCount > 300) return 4;
  if (personCount > 100) return 6;
  return 10;
}

/** Calcule le layout du graphe fourni. Débounce léger + délestage vers un
 * Web Worker au-delà de WORKER_THRESHOLD personnes pour ne pas bloquer le
 * thread principal sur de grands arbres (500+). */
export function useTreeLayout(graph: TreeGraph): {
  layout: LayoutResult | null;
  computing: boolean;
  /** Relance l'ordonnancement plusieurs fois (bruit aléatoire sur les
   * départages) et garde le meilleur agencement trouvé (moins de
   * croisements) — appelé par le bouton ⤾ Réorganiser. Retourne le nombre de
   * croisements résiduels avant/après pour le message de confirmation. */
  reoptimize: () => Promise<{ before: number; after: number }>;
} {
  const [layout, setLayout] = useState<LayoutResult | null>(null);
  const [computing, setComputing] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const graphRef = useRef(graph);
  graphRef.current = graph;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const graphKey = JSON.stringify({
    p: graph.persons.map((p) => [
      p.id,
      p.prénom,
      p.nom,
      p.dateNaissance,
      p.dateDécès,
      p.vivant,
      p.unionParentale,
    ]),
    u: graph.unions.map((u) => [u.id, u.partenaires, u.enfants, u.type]),
  });

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const sizeMap = buildCardSizeMap(graph.persons);
      if (graph.persons.length > WORKER_THRESHOLD) {
        setComputing(true);
        computeInWorker(graph, [...sizeMap.entries()]).then((result) => {
          setLayout(result);
          setComputing(false);
        });
      } else {
        const result = computeLayout(graph, {
          getCardSize: (id) => sizeMap.get(id) ?? { width: 160, height: 76 },
        });
        setLayout(result);
      }
    }, 60);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphKey]);

  const reoptimize = useCallback(async () => {
    const currentGraph = graphRef.current;
    const before = layoutRef.current?.crossingCount ?? 0;
    const sizeMap = buildCardSizeMap(currentGraph.persons);
    const attempts = reoptimizeAttemptsFor(currentGraph.persons.length);
    setComputing(true);
    try {
      const result =
        currentGraph.persons.length > WORKER_THRESHOLD
          ? await computeInWorker(currentGraph, [...sizeMap.entries()], attempts)
          : computeBestLayout(
              currentGraph,
              { getCardSize: (id) => sizeMap.get(id) ?? { width: 160, height: 76 } },
              attempts
            );
      setLayout(result);
      return { before, after: result.crossingCount };
    } finally {
      setComputing(false);
    }
  }, []);

  return { layout, computing, reoptimize };
}
