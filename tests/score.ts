import { readFileSync } from "node:fs";
import { DEFAULTS } from "@/lib/pay";
import type { Reading } from "@/lib/reading";
import type { FilterKey, Filters } from "@/lib/types";

export const load = (p: string) => JSON.parse(readFileSync(`public/data/${p}.json`, "utf8"));
export const states = load("states"), index = load("index");
export const schoolsOf = async (s: string) => load(`s/${s}`);

/** want: the filters a careful person would set; a list means any of them is right. read: the place as the question puts it. */
export type Question = {
  q: string;
  want: Partial<Record<FilterKey, string | number | string[]>>;
  read: { years: number; place: [Reading["place_type"], string, string]; unused: string[] };
};
export const questions: Question[] = JSON.parse(readFileSync("tests/questions.json", "utf8"));
/** Written before the prompt was tuned on the 200, to give a fairer score. */
export const fresh: Pick<Question, "q" | "want">[] = JSON.parse(readFileSync("tests/questions-fresh.json", "utf8"));

/** Filters that came out wrong. Everything not asked for has to stay at its default. */
export function wrong(got: Filters, want: Question["want"]): string[] {
  return (Object.keys(DEFAULTS) as FilterKey[]).filter((k) => {
    const w = want[k] ?? DEFAULTS[k];
    return Array.isArray(w) ? !w.includes(got[k] as string) : got[k] !== w;
  }).map((k) => `${k}: ${JSON.stringify(got[k])}, not ${JSON.stringify(want[k] ?? DEFAULTS[k])}`);
}
