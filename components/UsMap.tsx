"use client";
import { geoAlbersUsa, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { memo } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import topo from "us-atlas/states-10m.json";
import { kay, RAMP, shade, usd } from "@/lib/pay";
import type { StateRow } from "@/lib/types";

const atlas = topo as unknown as Topology<{ states: GeometryCollection<{ name: string }> }>;
export const STATES = feature(atlas, atlas.objects.states) as FeatureCollection<Geometry, { name: string }>;
const projection = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const path = geoPath(projection);
/** Cities with their own figures get a dot, so one city never colors its whole state. dx, dy: where the label sits. */
const CITIES: Record<string, { at: [number, number]; dx: number; dy: number }> = { NYC: { at: [-74, 40.7], dx: 50, dy: 8 }, CHI: { at: [-87.65, 41.85], dx: -40, dy: 0 }, DCPS: { at: [-77.03, 38.9], dx: 68, dy: 6 } };
/** Pay for one role in one place: a state by its letters, or a city. */
export type Figure = { id: string; name: string; pay: number };
const SHAPES = new Map(STATES.features.map((f) => [f.properties.name, { d: path(f) ?? "", c: path.centroid(f) }]));
/** States too small to hold a label get a pill at the right edge. */
const TINY = ["VT", "NH", "MA", "RI", "CT", "NJ", "DE", "MD", "DC"];
const NUDGE: Record<string, [number, number]> = { FL: [16, 6], LA: [-10, 0], MI: [14, 28], HI: [-14, -16], ID: [0, 18], CA: [-8, 0], KY: [8, 0], WV: [-3, 5], VA: [8, 5] };
const k = (v: number) => Math.round(v / 1000) + "k";

/** figures: pay for one role, by place id, only where there is some. Without it, every state shows its teacher average. */
function UsMap({ states, metric, min, figures, onPick }: { states: StateRow[]; metric: "avg" | "st"; min: number; figures?: Record<string, Figure>; onPick: (id: string) => void }) {
  const fill = (s: StateRow) => (figures ? (figures[s.a] ? RAMP[2] : "#fff") : s[metric] && s[metric].v >= min ? RAMP[shade(s[metric].v, metric)] : "#fff");
  const say = (s: StateRow) => (figures ? (figures[s.a] ? `${figures[s.a].name}, ${usd(figures[s.a].pay)}` : `${s.n}, no figure for this role`) : s[metric] ? `${s.n}, ${usd(s[metric].v)}` : `${s.n}, no ${metric === "avg" ? "average" : "starting pay"} yet`);
  return (
    <svg viewBox="-20 0 1090 620" className="map-svg" role="group" aria-label="Map of teacher pay by state">
      {states.map((s) => (
        <path key={s.a} className={(figures ? figures[s.a] : s[metric]) ? "st" : "st none"} d={SHAPES.get(s.n)?.d} fill={fill(s)} role="button" tabIndex={0} aria-label={say(s)}
          onClick={() => onPick(s.a)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(s.a); } }}>
          <title>{say(s)}</title>
        </path>
      ))}
      {states.filter((s) => (figures ? figures[s.a] : !TINY.includes(s.a))).map((s) => {
        const c = SHAPES.get(s.n)?.c;
        if (!c) return null;
        const [dx, dy] = NUDGE[s.a] ?? [0, 0];
        return (
          <g key={s.a} className="st-label" transform={`translate(${(c[0] + dx).toFixed(1)},${(c[1] + dy).toFixed(1)})`}>
            <text y={-1} fontWeight={600}>{s.a}</text>{(figures || s[metric]) && <text y={13}>{figures ? kay(figures[s.a].pay) : k(s[metric]!.v)}</text>}
          </g>
        );
      })}
      {figures && Object.values(figures).map((x) => {
        const city = CITIES[x.id], c = city && projection(city.at);
        return c && (
          <g key={x.id} className="st" role="button" tabIndex={0} aria-label={`${x.name}, ${usd(x.pay)}`} transform={`translate(${c[0].toFixed(1)},${c[1].toFixed(1)})`}
            onClick={() => onPick(x.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(x.id); } }}>
            <circle r="7" fill={RAMP[2]} stroke="#fff" strokeWidth="1.5" />
            <g className="st-label" transform={`translate(${city.dx},${city.dy})`}><text y={-1} fontWeight={600}>{x.name}</text><text y={13}>{kay(x.pay)}</text></g>
          </g>
        );
      })}
      {!figures && TINY.map((a, j) => {
        const s = states.find((x) => x.a === a);
        return s && (
          <g key={a} className="st" onClick={() => onPick(a)} aria-hidden="true" transform={`translate(972,${120 + j * 33})`}>
            <rect width="82" height="27" rx="13.5" fill={fill(s)} stroke={fill(s) === "#fff" ? "#d9d6d5" : "none"} /><text x="41" y="18" className="tiny">{a}{s[metric] && ` ${k(s[metric].v)}`}</text>
          </g>
        );
      })}
    </svg>
  );
}
export default memo(UsMap);
