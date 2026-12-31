// Split the national county map into one small file per state: public/geo/TX.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve("us-atlas/counties-10m.json"), "utf8"));
const names = new Map(JSON.parse(readFileSync("scripts/nea-state-pay.json", "utf8")).map((s) => [s.n, s.a]));
const fips = new Map(topo.objects.states.geometries.map((g) => [g.id, names.get(g.properties.name)]));
const round = (c) => (typeof c[0] === "number" ? c.map((n) => Math.round(n * 1000) / 1000) : c.map(round));

const by = {};
for (const f of feature(topo, topo.objects.counties).features) {
  const st = fips.get(f.id.slice(0, 2));
  if (!st) continue;
  (by[st] ??= []).push({
    type: "Feature",
    properties: { n: f.properties.name },
    geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) },
  });
}
mkdirSync("public/geo", { recursive: true });
for (const [st, features] of Object.entries(by))
  writeFileSync(`public/geo/${st}.json`, JSON.stringify({ type: "FeatureCollection", features }));
console.log(Object.keys(by).length, "states");
