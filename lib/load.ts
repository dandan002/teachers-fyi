import type { FeatureCollection, Geometry } from "geojson";
import type { PlaceIndex, SchoolRow, StateData } from "./types";

const cache = new Map<string, Promise<unknown>>();
function get<T>(url: string): Promise<T> {
  let p = cache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url} ${r.status}`);
      return r.json() as Promise<T>;
    });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}
export type Counties = FeatureCollection<Geometry, { n: string }>;
export const loadState = (a: string) => get<StateData>(`/data/d/${a}.json`);
export const loadSchools = (a: string) => get<SchoolRow[]>(`/data/s/${a}.json`);
export const loadIndex = () => get<PlaceIndex>("/data/index.json");
export const loadCounties = (a: string) => get<Counties>(`/geo/${a}.json`);
