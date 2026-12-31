"use client";
import { geoAlbers, geoCentroid, geoMercator, geoPath } from "d3-geo";
import { select } from "d3-selection";
import "d3-transition";
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import type { Feature, FeatureCollection, Geometry, MultiPoint } from "geojson";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Counties } from "@/lib/load";
import { kay, THIRDS, usd, type View } from "@/lib/pay";
import type { District } from "@/lib/types";
import { Minus, Plus } from "./Icons";
import { STATES } from "./UsMap";

const PILL_H = 26, LIFT = 26, MAX_PILLS = 60;

/** One state: counties, a dot per district, and pay pills wherever they fit. */
export default function StateMap({ name, counties, districts, view, focus, selected, cardHeight, onPick }: {
  name: string;
  counties: Counties;
  districts: District[];
  view: View;
  focus: string; // changes whenever the map should move to the chosen place
  selected: string;
  cardHeight: number;
  onPick: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const zoomer = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  const [t, setT] = useState<ZoomTransform>(zoomIdentity);

  useEffect(() => {
    const el = box.current!;
    const seen = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height);
      setSize((s) => (s && s[0] === w && s[1] === h ? s : [w, h]));
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const base = useMemo(() => {
    if (!size) return null;
    const [w, h] = size;
    // Alaska crosses the date line, which Albers handles and Mercator does not.
    const c = geoCentroid(counties);
    const proj = name === "Hawaii" ? geoMercator() : geoAlbers().rotate([-c[0], 0]).center([0, c[1]]).parallels([c[1] - 4, c[1] + 4]);
    const pad = Math.min(48, w * 0.07);
    const shape = name === "Hawaii" ? mainIslands(counties) : counties;
    proj.fitExtent([[pad, 60], [w - pad, h - 28]], shape as FeatureCollection);
    const path = geoPath(proj);
    const at = new Map<string, [number, number]>();
    const middle = new Map(counties.features.map((f) => [f.properties.n.toLowerCase(), path.centroid(f)]));
    for (const d of districts) {
      const p = d.x != null && d.y != null ? proj([d.x, d.y]) : middle.get((d.c ?? "").toLowerCase().replace(/ (county|parish)$/, ""));
      if (p && Number.isFinite(p[0])) at.set(d.i, p as [number, number]);
    }
    return {
      at,
      states: STATES.features.filter((f) => f.properties.name !== name).map((f) => path(f) ?? "").filter(Boolean),
      counties: counties.features.map((f) => ({ n: f.properties.n, d: path(f) ?? "", c: path.centroid(f), w: path.bounds(f) })),
    };
  }, [counties, districts, name, size]);

  useEffect(() => {
    if (!size || !svg.current) return;
    const z = zoom<SVGSVGElement, unknown>().scaleExtent([1, 40]).translateExtent([[-80, -80], [size[0] + 80, size[1] + 260]])
      .on("zoom", (e) => setT(e.transform));
    zoomer.current = z;
    const s = select(svg.current);
    s.call(z).on("dblclick.zoom", null);
    return () => { s.on(".zoom", null); };
  }, [size]);

  // Move to the chosen place, or back out to the whole state.
  const moved = useRef(false);
  useEffect(() => {
    if (!base || !size || !svg.current || !zoomer.current) return;
    const pts = view.place.length < districts.length ? view.place.flatMap((d) => { const p = base.at.get(d.i); return p ? [p] : []; }) : [];
    let to = zoomIdentity;
    if (pts.length) {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const room = size[1] - cardHeight;
      const k = Math.min((size[0] - 120) / (x1 - x0 + 1), (room - 130) / (y1 - y0 + 1), pts.length === 1 ? 6 : 14);
      const kk = Math.max(1, k);
      to = zoomIdentity.translate(size[0] / 2, 20 + room / 2).scale(kk).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    }
    const calm = !moved.current || matchMedia("(prefers-reduced-motion: reduce)").matches;
    moved.current = true;
    const s = select(svg.current);
    if (calm) s.call(zoomer.current.transform, to); else s.transition().duration(450).call(zoomer.current.transform, to);
    // Only a new place or a new size moves the map; other filters leave it where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, focus]);

  // Keep the chosen district clear of the card that opens over the map.
  useEffect(() => {
    const p = base?.at.get(selected);
    if (!p || !size || !svg.current || !zoomer.current || !cardHeight) return;
    const under = t.applyY(p[1]) - (size[1] - cardHeight - 24);
    if (under > 0) select(svg.current).transition().duration(250).call(zoomer.current.translateBy, 0, -under / t.k);
    // Only when a card opens: dragging the map afterwards is up to the reader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, cardHeight, base]);

  const marks = useMemo(() => {
    if (!base || !size) return null;
    const hit = new Map(view.hits.map((h) => [h.d.i, h]));
    const on = (id: string): [number, number] | null => {
      const p = base.at.get(id);
      if (!p) return null;
      const x = t.applyX(p[0]), y = t.applyY(p[1]);
      return x > -20 && y > -20 && x < size[0] + 20 && y < size[1] + 20 ? [x, y] : null;
    };
    const others: { d: District; x: number; y: number }[] = [];
    const inPlace = new Set(view.place.map((d) => d.i));
    for (const d of districts) {
      if (hit.has(d.i)) continue;
      const p = on(d.i);
      if (p) others.push({ d, x: p[0], y: p[1] });
    }
    const dots = view.hits.flatMap((h) => { const p = on(h.d.i); return p ? [{ h, x: p[0], y: p[1] }] : []; });
    const taken: [number, number, number, number][] = [[0, 0, 124, 60], [size[0] - 250, 0, size[0], 54], [size[0] - 60, 0, size[0], 150]];
    const pills: { h: (typeof dots)[0]["h"]; x: number; y: number; px: number; py: number; w: number; text: string }[] = [];
    // The chosen district first, then districts with the most schools.
    const order = [...dots].sort((a, b) => Number(b.h.d.i === selected) - Number(a.h.d.i === selected) || (b.h.d.z ?? 0) - (a.h.d.z ?? 0));
    for (const { h, x, y } of order) {
      if (pills.length >= MAX_PILLS) break;
      const text = (h.f.guess ? "≈" : "") + kay(h.f.pay);
      const w = 22 + text.length * 7.3;
      for (const [dx, dy] of [[0, -LIFT], [0, LIFT], [w * 0.7, -LIFT * 0.7], [-w * 0.7, -LIFT * 0.7], [w * 0.7, LIFT * 0.7], [-w * 0.7, LIFT * 0.7]]) {
        const px = x + dx, py = y + dy;
        const r: [number, number, number, number] = [px - w / 2 - 3, py - PILL_H / 2 - 3, px + w / 2 + 3, py + PILL_H / 2 + 3];
        const free = r[0] > 0 && r[1] > 0 && r[2] < size[0] && r[3] < size[1] && !taken.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
        if (!free && !(h.d.i === selected && dy === LIFT * 0.7 && dx < 0)) continue;
        taken.push(r, [x - 4, y - 4, x + 4, y + 4]);
        pills.push({ h, x: px, y: py, px: x, py: y, w, text });
        break;
      }
    }
    return { others, dots, pills, inPlace };
  }, [base, size, t, view, districts, selected]);

  const step = (k: number) => svg.current && zoomer.current && select(svg.current).transition().duration(200).call(zoomer.current.scaleBy, k);

  return (
    <div ref={box} className="map-box">
      <svg ref={svg} className="map-svg grab" role="group" aria-label={`Map of districts in ${name} with pay`}>
        {base && marks && size && (
          <>
            <g transform={t.toString()}>
              {base.states.map((d, i) => <path key={i} d={d} className="outside" />)}
              {base.counties.map((c, i) => <path key={i} d={c.d} className="county" />)}
            </g>
            <g className="county-names">
              {base.counties.map((c, i) => {
                const wide = (c.w[1][0] - c.w[0][0]) * t.k, x = t.applyX(c.c[0]), y = t.applyY(c.c[1]);
                return wide > c.n.length * 9 + 16 && x > 0 && x < size[0] && y > 0 && y < size[1] ? <text key={i} x={x} y={y}>{c.n}</text> : null;
              })}
            </g>
            {marks.others.map(({ d, x, y }) => (
              <circle key={d.i} className="dot none" cx={x} cy={y} r={3} opacity={marks.inPlace.has(d.i) ? 1 : 0.5} onClick={() => onPick(d.i)}><title>{d.n}</title></circle>
            ))}
            {marks.dots.map(({ h, x, y }) => (
              <circle key={h.d.i} className="dot" cx={x} cy={y} r={h.d.i === selected ? 6 : 4.5} fill={THIRDS[h.third]} onClick={() => onPick(h.d.i)}>
                <title>{`${h.d.n}, ${h.f.guess ? "about " : ""}${usd(h.f.pay)}`}</title>
              </circle>
            ))}
            {marks.pills.map((p) => (
              <g key={p.h.d.i} className="stem"><line x1={p.px} y1={p.py} x2={p.x} y2={p.y} /><circle cx={p.px} cy={p.py} r={3} /></g>
            ))}
            {[...marks.pills].reverse().map((p) => (
              <g key={p.h.d.i} className={"pin" + (p.h.d.i === selected ? " on" : "")} data-id={p.h.d.i} onClick={() => onPick(p.h.d.i)}>
                <title>{`${p.h.d.n}, ${usd(p.h.f.pay)}`}</title>
                <rect x={p.x - p.w / 2} y={p.y - PILL_H / 2} width={p.w} height={PILL_H} rx={PILL_H / 2} fill={THIRDS[p.h.third]} />
                <text x={p.x} y={p.y + 4.5}>{p.text}</text>
              </g>
            ))}
          </>
        )}
      </svg>
      <div className="zoom"><button type="button" aria-label="Zoom in" onClick={() => step(1.8)}><Plus /></button><button type="button" aria-label="Zoom out" onClick={() => step(1 / 1.8)}><Minus /></button></div>
    </div>
  );
}

/** Hawaii's county shape runs out to Midway; fit the islands people live on. */
function mainIslands(_: Counties): FeatureCollection {
  const f: Feature<MultiPoint> = { type: "Feature", properties: {}, geometry: { type: "MultiPoint", coordinates: [[-160.3, 18.9], [-154.8, 22.3]] } };
  return { type: "FeatureCollection", features: [f as Feature<Geometry>] };
}
