"use client";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { zoomIdentity } from "d3-zoom";
import type { FeatureCollection, Geometry } from "geojson";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import topo from "us-atlas/states-10m.json";
import { kay, RAMP, shade } from "@/lib/pay";
import type { StateRow } from "@/lib/types";
import { MapTip, ZoomButtons } from "./MapParts";
import { usePan, useSize, type Size, type Tip } from "./pan";

const atlas = topo as unknown as Topology<{ states: GeometryCollection<{ name: string }> }>;
export const STATES = feature(atlas, atlas.objects.states) as FeatureCollection<Geometry, { name: string }>;
const projection = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const path = geoPath(projection);
const TOP = path.bounds(STATES)[0][1], WIDE = 975, HIGH = path.bounds(STATES)[1][1] - TOP;
/** Cities with their own figures get a dot, so one city never colors its whole state. side: where the label sits. */
const CITIES: Record<string, { at: [number, number]; side: 1 | -1 }> = { NYC: { at: [-74, 40.7], side: 1 }, CHI: { at: [-87.65, 41.85], side: -1 }, DCPS: { at: [-77.03, 38.9], side: 1 },
  MNPS: { at: [-86.78, 36.16], side: 1 }, HCPSS: { at: [-76.93, 39.25], side: 1 }, SPFMA: { at: [-72.58, 42.1], side: 1 }, WORC: { at: [-71.8, 42.27], side: 1 } };
/** Pay for one role in one place: a state by its letters, or a city. */
export type Figure = { id: string; name: string; pay: number };
/** A figure a state or survey gives, shown paler than those from records. */
export type Stated = Record<string, { v: number; g?: 1 }>;
const SHAPES = new Map(STATES.features.map((f) => {
  const b = path.bounds(f);
  return [f.properties.name, { d: path(f) ?? "", c: path.centroid(f), w: b[1][0] - b[0][0], h: b[1][1] - b[0][1] }];
}));
/** States too small to hold a label get a pill beside the map, or under it on a phone. */
const TINY = ["VT", "NH", "MA", "RI", "CT", "NJ", "DE", "MD", "DC"];
const NUDGE: Record<string, [number, number]> = { OH: [-6, -6], FL: [16, 6], LA: [-10, 0], MI: [14, 28], HI: [-14, -16], ID: [0, 18], CA: [-8, 0], KY: [8, 0], WV: [-3, 5], VA: [8, 5] };
const k = (v: number) => Math.round(v / 1000) + "k";
const PILL: Size = [68, 26];

/** figures: pay for one role, by place id, only where there is some. Without it, every state shows its teacher average. */
function UsMap({ states, metric, min, figures, stated, tip, selected, cardHeight, onPick }: {
  states: StateRow[]; metric: "avg" | "st"; min: number; figures?: Record<string, Figure>; stated?: Stated; tip: (id: string) => Tip;
  selected: string; cardHeight: number; onPick: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const size = useSize(box);
  const { t, to, by, step, keys, touch } = usePan(svg, size);
  const [over, setOver] = useState<{ id: string; at?: [number, number] } | null>(null);

  const [W, H] = size ?? [680, 700];       // the page is first drawn without knowing its size
  const phone = W < 560;
  const fit = useMemo(() => {
    const [x0, x1, y0, y1] = phone ? [10, W - 8, 92, H - 84] : [16, W - PILL[0] - 28, 60, H - 24];
    const s = Math.min((x1 - x0) / WIDE, (y1 - y0) / HIGH);
    return { s, x: (x0 + x1 - WIDE * s) / 2, y: (y0 + y1 - HIGH * s) / 2 - TOP * s };
  }, [W, H, phone]);
  const scale = fit.s * t.k;
  const on = (p: [number, number]): [number, number] => [t.applyX(fit.x + p[0] * fit.s), t.applyY(fit.y + p[1] * fit.s)];
  const spot = (id: string): [number, number] | null => {
    if (CITIES[id]) { const p = projection(CITIES[id].at); return p && on(p); }
    const s = states.find((x) => x.a === id), c = s && SHAPES.get(s.n)?.c;
    return c ? on(c) : null;
  };

  // Keep the chosen place clear of its card, and put the map back when the card closes.
  useEffect(() => {
    if (!size) return;
    if (!selected) { if (t.k < 1.01 && (t.x || t.y)) to(zoomIdentity); return; }
    const p = spot(selected);
    if (!p || !cardHeight) return;
    const under = p[1] - (H - cardHeight - 40);
    if (under > 0) by(0, -under);
    // Only when a card opens or closes: dragging the map afterwards is up to the reader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, cardHeight, size]);

  const value = (s: StateRow) => (figures ? figures[s.a]?.pay ?? stated?.[s.a]?.v : s[metric]?.v);
  const fill = (s: StateRow) => { const v = value(s); return !v ? "#fff" : figures ? RAMP[figures[s.a] ? 2 : 0] : v >= min ? RAMP[shade(v, metric)] : "#fff"; };
  const say = (id: string) => { const x = tip(id); return [x.title, x.pay, x.sub].filter(Boolean).join(", "); };
  /** City dots sit close together and their touch areas overlap, so the closest one to the pointer wins. */
  const closest = (id: string, e: React.MouseEvent) => {
    if (!CITIES[id] || !e.detail && e.type === "click") return id;   // pressed without a pointer
    const r = box.current!.getBoundingClientRect(), far = (c: string) => { const p = spot(c)!; return Math.hypot(p[0] + r.left - e.clientX, p[1] + r.top - e.clientY); };
    return Object.keys(figures ?? {}).filter((c) => CITIES[c]).reduce((best, c) => (far(c) < far(best) ? c : best), id);
  };
  const acts = (id: string) => ({
    role: "button", tabIndex: 0, "aria-label": say(id), "aria-pressed": id === selected,
    onClick: (e: React.MouseEvent) => onPick(closest(id, e)),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(id); } },
    onFocus: (e: React.FocusEvent<SVGElement>) => {
      if (!e.currentTarget.matches(":focus-visible")) return;
      setOver({ id });
      const p = spot(id);                    // bring a place reached by keyboard into view
      if (p && t.k > 1.01 && (p[0] < 20 || p[1] < 20 || p[0] > W - 20 || p[1] > H - 20)) by(W / 2 - p[0], H / 2 - p[1]);
    },
    onBlur: () => setOver(null),
    onPointerMove: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return setOver(null);
      const r = box.current!.getBoundingClientRect();
      setOver({ id: closest(id, e), at: [e.clientX - r.left, e.clientY - r.top] });
    },
    onPointerLeave: () => setOver(null),
  });
  const ring = (id: string) => { const s = states.find((x) => x.a === id); return s && SHAPES.get(s.n)?.d; };
  const pills = t.k < 1.5 && !figures;
  const pillAt = (j: number): [number, number] => phone
    ? [W / 2 + ((j < 5 ? j : j - 5) - (j < 5 ? 2.5 : 2)) * (PILL[0] + 5) + 2.5, H - (j < 5 ? 66 : 34)]
    : [W - PILL[0] - 14, Math.max(160, fit.y + 110 * fit.s) + j * (PILL[1] + 6)];
  // Biggest states first, and no label on top of another.
  const labels: { s: StateRow; v?: number; x: number; y: number }[] = [];
  const half = figures ? 20 : 12.5;
  // A city's label shows only where it clears the other cities.
  const cities: { id: string; y: number; from: number; to: number; named: boolean }[] = [];
  for (const { id, name } of Object.values(figures ?? {})) {
    const p = CITIES[id] && spot(id);
    if (!p) continue;
    const { side } = CITIES[id], box = (w: number) => ({ id, y: p[1], from: p[0] - (side < 0 ? w : 8), to: p[0] + (side > 0 ? w : 8) });
    const long = box(Math.max(name.length * 6.2, 44) + 11);
    const named = (!phone || t.k > 2) && !cities.some((c) => Math.abs(c.y - long.y) < 24 && long.to > c.from && long.from < c.to);
    cities.push({ ...(named ? long : box(8)), named });
  }
  for (const s of [...states].sort((a, b) => (SHAPES.get(b.n)?.w ?? 0) - (SHAPES.get(a.n)?.w ?? 0))) {
    const g = SHAPES.get(s.n), v = value(s);
    if (!g || (figures && !v) || (pills && TINY.includes(s.a)) || g.w * scale < (figures ? 38 : 26) || g.h * scale < 22) continue;
    const [dx, dy] = NUDGE[s.a] ?? [0, 0], [x, y] = on([g.c[0] + dx, g.c[1] + dy]);
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40 || labels.some((l) => Math.abs(l.x - x) < half * 2 && Math.abs(l.y - y) < 22)
      || (!figures?.[s.a] && cities.some((c) => Math.abs(c.y - y) < 22 && x + 14 > c.from && x - 14 < c.to))) continue;
    labels.push({ s, v, x, y });
  }
  const tipAt = over && over.id !== selected && (over.at ?? spot(over.id));

  return (
    <div ref={box} className="map-box" onKeyDown={keys}>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="map-svg grab" style={touch} tabIndex={0} role="group" aria-label={`Map of ${figures ? "pay by place" : "teacher pay by state"}. Use plus and minus to zoom, and arrow keys to move.`}>
        <g transform={`translate(${t.x},${t.y}) scale(${t.k}) translate(${fit.x},${fit.y}) scale(${fit.s})`}>
          {states.map((s) => <path key={s.a} data-id={s.a} className={value(s) ? "st" : "st none"} d={SHAPES.get(s.n)?.d} fill={fill(s)} {...acts(s.a)} />)}
          {[over?.id, selected].map((id, i) => id && ring(id) && <path key={i} d={ring(id)} className={i ? "st-ring on" : "st-ring"} />)}
        </g>
        {labels.map(({ s, v, x, y }) => (
          <g key={s.a} className="st-label" transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}><text y={v ? -1 : 4} fontWeight={600}>{s.a}</text>{v && <text y={11}>{figures?.[s.a] ? kay(v) : (figures && stated?.[s.a]?.g ? "≈" : "") + k(v)}</text>}</g>
        ))}
        {figures && Object.values(figures).map((x) => {
          const city = CITIES[x.id], p = city && spot(x.id);
          return p && (
            <g key={x.id} data-id={x.id} className={"st city" + (x.id === selected || x.id === over?.id ? " on" : "")} transform={`translate(${p[0].toFixed(1)},${p[1].toFixed(1)})`} {...acts(x.id)}>
              <circle r="16" fill="transparent" /><circle r="6.5" fill={RAMP[2]} className="city-dot" />
              {cities.some((c) => c.id === x.id && c.named) && <g className="st-label" style={{ textAnchor: city.side > 0 ? "start" : "end" }} transform={`translate(${city.side * 11},0)`}><text y={-1} fontWeight={600}>{x.name}</text><text y={11}>{kay(x.pay)}</text></g>}
            </g>
          );
        })}
        {pills && TINY.map((a, j) => {
          const s = states.find((x) => x.a === a), [x, y] = pillAt(j);
          return s && (
            <g key={a} className="st" {...acts(a)} tabIndex={-1} role={undefined} aria-pressed={undefined} aria-label={undefined} aria-hidden="true" transform={`translate(${x},${y})`}>
              <rect width={PILL[0]} height={PILL[1]} rx={PILL[1] / 2} fill={fill(s)} stroke={a === selected || a === over?.id ? "#1b1718" : fill(s) === "#fff" ? "#d9d6d5" : "none"} strokeWidth={a === selected ? 2 : 1.5} />
              <text x={PILL[0] / 2} y={PILL[1] / 2 + 4} className="tiny">{a}{value(s) && ` ${k(value(s)!)}`}</text>
            </g>
          );
        })}
      </svg>
      <ZoomButtons step={step} />
      {size && over && tipAt && <MapTip tip={tip(over.id)} at={tipAt} size={size} />}
    </div>
  );
}
export default memo(UsMap);
