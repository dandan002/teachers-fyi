"use client";
import { geoAlbers, geoCentroid, geoMercator, geoPath } from "d3-geo";
import { zoomIdentity } from "d3-zoom";
import type { Feature, FeatureCollection, Geometry, MultiPoint } from "geojson";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { Counties } from "@/lib/load";
import { kay, THIRDS, usd, type View } from "@/lib/pay";
import type { District } from "@/lib/types";
import { MapTip, ZoomButtons } from "./MapParts";
import { usePan, useSize, type Tip } from "./pan";
import { STATES } from "./UsMap";

/** "Cook County" as the county shapes name it. */
const plain = (c = "") => c.toLowerCase().replace(/ (county|parish)$/, "");
type Spot = { kind: "district" | "county" | "state" | "none"; id: string; at: [number, number]; tip: Tip };

const PILL_H = 26, LIFT = 26, MAX_PILLS = 60;

/** One state: counties, a dot per district, and pay pills wherever they fit. A county or a neighbouring state can be picked too. */
export default function StateMap({ name, counties, districts, view, focus, selected, county, cardHeight, onPick, onCounty, onState }: {
  name: string;
  counties: Counties;
  districts: District[];
  view: View;
  focus: string; // changes whenever the map should move to the chosen place
  selected: string;
  county: string;
  cardHeight: number;
  onPick: (id: string) => void;
  onCounty: (name: string) => void;
  onState: (name: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const size = useSize(box);
  const { t, to, by, step, keys, touch } = usePan(svg, size);
  const [over, setOver] = useState<Spot | null>(null);
  /** County shape -> its name in the district list, and how many districts it has. */
  const inCounty = useMemo(() => {
    const out = new Map<string, { name: string; n: number }>();
    for (const d of districts) if (d.c) { const k = plain(d.c), was = out.get(k); out.set(k, { name: was?.name ?? d.c, n: (was?.n ?? 0) + 1 }); }
    return out;
  }, [districts]);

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
      const p = d.x != null && d.y != null ? proj([d.x, d.y]) : middle.get(plain(d.c));
      if (p && Number.isFinite(p[0])) at.set(d.i, p as [number, number]);
    }
    return {
      at,
      states: STATES.features.filter((f) => f.properties.name !== name).map((f) => ({ n: f.properties.name, d: path(f) ?? "" })).filter((x) => x.d),
      counties: counties.features.map((f) => ({ n: f.properties.n, d: path(f) ?? "", c: path.centroid(f), w: path.bounds(f) })),
    };
  }, [counties, districts, name, size]);

  // Move to the chosen place, or back out to the whole state.
  const moved = useRef(false);
  useEffect(() => {
    if (!base || !size) return;
    const pts = view.place.length < districts.length ? view.place.flatMap((d) => { const p = base.at.get(d.i); return p ? [p] : []; }) : [];
    let next = zoomIdentity;
    if (pts.length) {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const room = size[1] - cardHeight;
      const k = Math.min((size[0] - 120) / (x1 - x0 + 1), (room - 130) / (y1 - y0 + 1), pts.length === 1 ? 6 : 14);
      const kk = Math.max(1, k);
      next = zoomIdentity.translate(size[0] / 2, 20 + room / 2).scale(kk).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    }
    to(next, moved.current ? 450 : 0);
    moved.current = true;
    // Only a new place or a new size moves the map; other filters leave it where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, focus]);

  // Keep the chosen district clear of the card that opens over the map.
  useEffect(() => {
    const p = base?.at.get(selected);
    if (!p || !size || !cardHeight) return;
    const under = t.applyY(p[1]) - (size[1] - cardHeight - 24);
    if (under > 0) by(0, -under);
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
    const taken: [number, number, number, number][] = [[0, 0, 190, 60], [size[0] - 250, 0, size[0], 54], size[0] < 660 ? [size[0] - 108, 0, size[0], 98] : [size[0] - 60, 0, size[0], 150]];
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

  /** What a pointer is on: a pill or the closest dot within reach, else the county, else the state next door. */
  const spotAt = (e: MouseEvent, reach: number): Spot | null => {
    if (!marks || !box.current) return null;
    const r = box.current.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const at: [number, number] = [x, y];
    const el = (e.target as Element).closest<SVGElement>("[data-id],[data-county],[data-state]")?.dataset;
    const pin = el?.id && marks.pills.find((p) => p.h.d.i === el.id);
    const paid = (h: (typeof marks.dots)[0]["h"]): Spot => ({ kind: "district", id: h.d.i, at, tip: { title: h.d.n, pay: (h.f.guess ? "≈ " : "") + usd(h.f.pay), sub: [h.d.c, h.f.staff != null && `${h.f.staff.toLocaleString("en-US")} staff`].filter(Boolean).join(" · ") } });
    if (pin) return paid(pin.h);
    const close = <T extends { x: number; y: number }>(list: T[], within: number) => list.reduce<{ m: T; far: number } | null>((best, m) => { const far = Math.hypot(m.x - x, m.y - y); return far <= within && (!best || far < best.far) ? { m, far } : best; }, null)?.m;
    const dot = close(marks.dots, reach);
    if (dot) return paid(dot.h);
    const bare = close(marks.others, reach * 0.8);
    if (bare) return { kind: "district", id: bare.d.i, at, tip: { title: bare.d.n, sub: marks.inPlace.has(bare.d.i) ? "No figure for these filters" : bare.d.c } };
    const c = el?.county && inCounty.get(el.county);
    if (c) return { kind: "county", id: c.name, at, tip: { title: c.name, sub: `${c.n} ${c.n === 1 ? "district" : "districts"}` } };
    if (el?.county) return { kind: "none", id: el.county, at, tip: { title: el.name ?? "", sub: "No districts here yet" } };
    return el?.state ? { kind: "state", id: el.state, at, tip: { title: el.state } } : null;
  };
  const press = (e: MouseEvent) => {
    const finger = (e.nativeEvent as globalThis.PointerEvent).pointerType === "touch";
    const s = spotAt(e, finger ? 18 : 9);
    setOver(null);
    if (s?.kind === "district") onPick(s.id);
    else if (s?.kind === "county") onCounty(s.id === county ? "" : s.id);
    else if (s?.kind === "state") onState(s.id);
  };
  const hover = (e: PointerEvent) => setOver(e.pointerType === "mouse" && !e.buttons ? spotAt(e, 9) : null);
  const ring = base?.counties.find((c) => plain(county) === c.n.toLowerCase()), lit = over?.kind === "county" ? base?.counties.find((c) => plain(over.id) === c.n.toLowerCase()) : undefined;

  return (
    <div ref={box} className="map-box" onKeyDown={keys}>
      <svg ref={svg} className="map-svg grab" style={{ ...touch, cursor: over && over.kind !== "none" ? "pointer" : undefined }} tabIndex={0} role="group" onClick={press} onPointerMove={hover} onPointerLeave={() => setOver(null)}
        aria-label={`Map of districts in ${name} with pay. Use plus and minus to zoom, and arrow keys to move.`}>
        {base && marks && size && (
          <>
            <g transform={t.toString()}>
              {base.states.map((d) => <path key={d.n} d={d.d} className="outside" data-state={d.n} />)}
              {base.counties.map((c, i) => <path key={i} d={c.d} className="county" data-county={c.n.toLowerCase()} data-name={c.n} />)}
              {lit && <path d={lit.d} className="county-ring" />}
              {ring && <path d={ring.d} className="county-ring on" />}
            </g>
            <g className="county-names">
              {base.counties.map((c, i) => {
                const wide = (c.w[1][0] - c.w[0][0]) * t.k, x = t.applyX(c.c[0]), y = t.applyY(c.c[1]);
                return wide > c.n.length * 9 + 16 && x > 0 && x < size[0] && y > 0 && y < size[1] ? <text key={i} x={x} y={y}>{c.n}</text> : null;
              })}
            </g>
            {marks.others.map(({ d, x, y }) => <circle key={d.i} className="dot none" cx={x} cy={y} r={d.i === selected ? 5 : 3} opacity={marks.inPlace.has(d.i) ? 1 : 0.5} />)}
            {marks.dots.map(({ h, x, y }) => <circle key={h.d.i} className="dot" cx={x} cy={y} r={h.d.i === selected || h.d.i === over?.id ? 6 : 4.5} fill={THIRDS[h.third]} />)}
            {marks.pills.map((p) => (
              <g key={p.h.d.i} className="stem"><line x1={p.px} y1={p.py} x2={p.x} y2={p.y} /><circle cx={p.px} cy={p.py} r={3} /></g>
            ))}
            {[...marks.pills].reverse().map((p) => (
              <g key={p.h.d.i} className={"pin" + (p.h.d.i === selected ? " on" : "")} data-id={p.h.d.i} role="button" tabIndex={0} aria-pressed={p.h.d.i === selected}
                aria-label={`${p.h.d.n}, ${p.h.f.guess ? "about " : ""}${usd(p.h.f.pay)}`} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(p.h.d.i); } }}>
                <rect x={p.x - p.w / 2} y={p.y - PILL_H / 2} width={p.w} height={PILL_H} rx={PILL_H / 2} fill={THIRDS[p.h.third]} />
                <text x={p.x} y={p.y + 4.5}>{p.text}</text>
              </g>
            ))}
          </>
        )}
      </svg>
      <ZoomButtons step={step} />
      {size && over && <MapTip tip={over.tip} at={over.at} size={size} />}
    </div>
  );
}

/** Hawaii's county shape runs out to Midway; fit the islands people live on. */
function mainIslands(_: Counties): FeatureCollection {
  const f: Feature<MultiPoint> = { type: "Feature", properties: {}, geometry: { type: "MultiPoint", coordinates: [[-160.3, 18.9], [-154.8, 22.3]] } };
  return { type: "FeatureCollection", features: [f as Feature<Geometry>] };
}
