import { select } from "d3-selection";
import "d3-transition";
import { zoom, zoomIdentity, zoomTransform, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

export type Size = [number, number];
/** Floating label: a name, what it pays, and a detail. */
export type Tip = { title: string; pay?: string; sub?: string };

/** The size of a box, kept up to date. */
export function useSize(box: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height);
      setSize((s) => (s && s[0] === w && s[1] === h ? s : [w, h]));
    });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, [box]);
  return size;
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Drag, wheel, pinch, buttons and keys for a map drawn in an svg. */
export function usePan(svg: RefObject<SVGSVGElement | null>, size: Size | null) {
  const zoomer = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null);
  const [t, setT] = useState<ZoomTransform>(zoomIdentity);
  useEffect(() => {
    if (!size || !svg.current) return;
    const el = svg.current;
    const z = zoom<SVGSVGElement, unknown>().extent([[0, 0], size]).scaleExtent([1, 40]).translateExtent([[-80, -80], [size[0] + 80, size[1] + 260]])
      // With the whole map in view, one finger scrolls the page past it. Two fingers zoom.
      .filter((e) => !e.button && (!e.ctrlKey || e.type === "wheel") && !(e.type === "touchstart" && e.touches.length < 2 && zoomTransform(el).k < 1.01))
      .on("zoom", (e) => setT(e.transform));
    zoomer.current = z;
    const s = select(el);
    s.call(z).on("dblclick.zoom", null);
    return () => { s.on(".zoom", null); };
  }, [svg, size]);

  const to = useCallback((next: ZoomTransform, ms = 250) => {
    if (!svg.current || !zoomer.current) return;
    const s = select(svg.current);
    if (!ms || calm()) s.call(zoomer.current.transform, next); else s.transition().duration(ms).call(zoomer.current.transform, next);
  }, [svg]);
  const step = useCallback((k: number) => {
    if (!svg.current || !zoomer.current) return;
    const s = select(svg.current);
    if (calm()) s.call(zoomer.current.scaleBy, k); else s.transition().duration(200).call(zoomer.current.scaleBy, k);
  }, [svg]);
  const by = useCallback((dx: number, dy: number) => {
    if (!svg.current || !zoomer.current) return;
    const s = select(svg.current), k = zoomTransform(svg.current).k;
    if (calm()) s.call(zoomer.current.translateBy, dx / k, dy / k); else s.transition().duration(200).call(zoomer.current.translateBy, dx / k, dy / k);
  }, [svg]);
  // Zooming can take the focused pill off the map. Keep the keys working by focusing the map itself.
  const keyed = useRef(false);
  useEffect(() => {
    if (keyed.current && document.activeElement === document.body) svg.current?.focus({ preventScroll: true });
  }, [svg, t]);
  const keys = useCallback((e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const move: Record<string, [number, number]> = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] };
    if (e.key === "+" || e.key === "=") step(1.8);
    else if (e.key === "-") step(1 / 1.8);
    else if (e.key === "0") to(zoomIdentity);
    else if (move[e.key] && t.k > 1.01) by(...move[e.key]);
    else return;
    keyed.current = true;
    e.preventDefault();
  }, [by, step, to, t.k]);
  return { t, to, by, step, keys, touch: { touchAction: t.k > 1.01 ? "none" : "pan-y" } as const };
}
