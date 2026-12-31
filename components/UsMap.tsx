"use client";
import { geoAlbersUsa, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { memo } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import topo from "us-atlas/states-10m.json";
import { RAMP, shade, usd } from "@/lib/pay";
import type { StateRow } from "@/lib/types";

const atlas = topo as unknown as Topology<{ states: GeometryCollection<{ name: string }> }>;
export const STATES = feature(atlas, atlas.objects.states) as FeatureCollection<Geometry, { name: string }>;
const path = geoPath(geoAlbersUsa().scale(1300).translate([487.5, 305]));
const SHAPES = new Map(STATES.features.map((f) => [f.properties.name, { d: path(f) ?? "", c: path.centroid(f) }]));
/** States too small to hold a label get a pill at the right edge. */
const TINY = ["VT", "NH", "MA", "RI", "CT", "NJ", "DE", "MD", "DC"];
const NUDGE: Record<string, [number, number]> = { FL: [16, 6], LA: [-10, 0], MI: [14, 28], HI: [-14, -16], ID: [0, 18], CA: [-8, 0], KY: [8, 0], WV: [-3, 5], VA: [8, 5] };
const k = (v: number) => Math.round(v / 1000) + "k";

function UsMap({ states, metric, min, onPick }: { states: StateRow[]; metric: "avg" | "st"; min: number; onPick: (a: string) => void }) {
  const fill = (s: StateRow) => (s[metric] >= min ? RAMP[shade(s[metric], metric)] : "#fff");
  return (
    <svg viewBox="-20 0 1090 620" className="map-svg" role="group" aria-label="Map of teacher pay by state">
      {states.map((s) => (
        <path key={s.a} className="st" d={SHAPES.get(s.n)?.d} fill={fill(s)} role="button" tabIndex={0} aria-label={`${s.n}, ${usd(s[metric])}`}
          onClick={() => onPick(s.a)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(s.a); } }}>
          <title>{`${s.n}, ${usd(s[metric])}`}</title>
        </path>
      ))}
      {states.filter((s) => !TINY.includes(s.a)).map((s) => {
        const c = SHAPES.get(s.n)?.c;
        if (!c) return null;
        const [dx, dy] = NUDGE[s.a] ?? [0, 0];
        return (
          <g key={s.a} className="st-label" transform={`translate(${(c[0] + dx).toFixed(1)},${(c[1] + dy).toFixed(1)})`}>
            <text y={-1} fontWeight={600}>{s.a}</text><text y={13}>{k(s[metric])}</text>
          </g>
        );
      })}
      {TINY.map((a, j) => {
        const s = states.find((x) => x.a === a);
        return s && (
          <g key={a} className="st" onClick={() => onPick(a)} aria-hidden="true" transform={`translate(972,${120 + j * 33})`}>
            <rect width="82" height="27" rx="13.5" fill={fill(s)} stroke={fill(s) === "#fff" ? "#d9d6d5" : "none"} /><text x="41" y="18" className="tiny">{a} {k(s[metric])}</text>
          </g>
        );
      })}
    </svg>
  );
}
export default memo(UsMap);
