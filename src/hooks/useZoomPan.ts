import { useCallback, useRef, useState } from "react";

export interface ViewTransform {
  x: number;
  y: number;
  scale: number;
}

const MIN_SCALE = 0.05;
const MAX_SCALE = 3;

export function useZoomPan(initial: ViewTransform = { x: 0, y: 0, scale: 1 }) {
  const [view, setView] = useState<ViewTransform>(initial);
  const dragging = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    pointerId: number;
  } | null>(null);
  const pinch = useRef<{ dist: number; scale: number } | null>(null);

  const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

  const onWheel = useCallback((e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    setView((v) => {
      const factor = Math.exp(-e.deltaY * 0.0015);
      const newScale = clampScale(v.scale * factor);
      const worldX = (cx - v.x) / v.scale;
      const worldY = (cy - v.y) / v.scale;
      return {
        scale: newScale,
        x: cx - worldX * newScale,
        y: cy - worldY * newScale,
      };
    });
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    // Clic gauche (avec ou sans Shift) ou clic molette (bouton du milieu) :
    // les deux permettent de déplacer la vue, y compris en démarrant le
    // glissement depuis une carte (le clic simple reste géré séparément par
    // l'événement `click` natif du navigateur, qui ne se déclenche pas si le
    // pointeur a bougé). Le clic droit reste réservé (menu contextuel).
    const isMouse = e.pointerType === "mouse";
    if (isMouse && e.button !== 0 && e.button !== 1) return;
    if (isMouse && e.button === 1) {
      // évite le mode "auto-scroll" natif de certains navigateurs au clic molette
      e.preventDefault();
    }
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragging.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: view.x,
      origY: view.y,
      pointerId: e.pointerId,
    };
  }, [view.x, view.y]);

  const onPointerMove = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging.current || dragging.current.pointerId !== e.pointerId) return;
    // On capture origX/origY dans des variables locales AVANT d'appeler
    // setView : la fonction passée à setView peut être exécutée par React
    // après ce tour d'événement (plusieurs pointermove en rafale = plusieurs
    // mises à jour mises en file), et si un pointerup entre-temps a remis
    // `dragging.current` à null, relire la ref DANS le callback plantait
    // (page blanche, surtout lors d'un déplacement rapide qui génère
    // beaucoup d'événements pointermove d'un coup).
    const { startX, startY, origX, origY } = dragging.current;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    setView((v) => ({ ...v, x: origX + dx, y: origY + dy }));
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (dragging.current?.pointerId === e.pointerId) dragging.current = null;
  }, []);

  const onTouchStart = useCallback((e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      pinch.current = { dist, scale: view.scale };
    }
  }, [view.scale]);

  const onTouchMove = useCallback((e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2 && pinch.current) {
      const [a, b] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const ratio = dist / (pinch.current.dist || 1);
      setView((v) => ({ ...v, scale: clampScale(pinch.current!.scale * ratio) }));
    }
  }, []);

  const onTouchEnd = useCallback(() => {
    pinch.current = null;
  }, []);

  const zoomBy = useCallback((factor: number, center?: { x: number; y: number }) => {
    setView((v) => {
      const newScale = clampScale(v.scale * factor);
      const cx = center?.x ?? 0;
      const cy = center?.y ?? 0;
      const worldX = (cx - v.x) / v.scale;
      const worldY = (cy - v.y) / v.scale;
      return { scale: newScale, x: cx - worldX * newScale, y: cy - worldY * newScale };
    });
  }, []);

  const zoomToFit = useCallback(
    (bounds: { minX: number; minY: number; width: number; height: number }, viewportW: number, viewportH: number, padding = 60) => {
      if (bounds.width <= 0 || bounds.height <= 0 || viewportW <= 0 || viewportH <= 0) return;
      const scale = clampScale(
        Math.min((viewportW - padding * 2) / bounds.width, (viewportH - padding * 2) / bounds.height)
      );
      const x = viewportW / 2 - (bounds.minX + bounds.width / 2) * scale;
      const y = viewportH / 2 - (bounds.minY + bounds.height / 2) * scale;
      setView({ x, y, scale });
    },
    []
  );

  return {
    view,
    setView,
    onWheel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    zoomBy,
    zoomToFit,
  };
}
