import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { ask } from "@/lib/ask";
import type { Filters } from "@/lib/types";

const load = (p: string) => JSON.parse(readFileSync(`public/data/${p}.json`, "utf8"));
const states = load("states"), index = load("index");
const run = (q: string) => ask(q, states, index, async (s) => load(`s/${s}`));

const cases: [string, Partial<Filters>][] = [
  ["Special ed near Pittsburgh, ten years in", { role: "sped", loc: "PA", near: "Pittsburgh", exp: 10 }],
  ["Special ed near Dallas, ten years in", { role: "sped", loc: "TX", near: "Dallas", exp: 10 }],
  ["Special ed near Dallas, ten years in, over $69k", { min: 69000, near: "Dallas" }],
  ["Which states pay new teachers best?", { loc: "us", metric: "st" }],
  ["What does Plano East pay with a master's?", { loc: "TX", degree: "m", district: "4835100" }],
  ["librarians in Philadelphia with 25 years", { role: "librarian", loc: "PA", near: "Philadelphia", exp: 25 }],
  ["Collin County teachers", { loc: "TX", county: "Collin County" }],
  ["teacher pay in California", { loc: "CA", near: "", district: "" }],
  ["counselors in New York", { loc: "NY", near: "", role: "counselor" }],
  ["Fresno Unified starting pay", { loc: "CA", district: "0614550", exp: 0 }],
  ["what do nurses actually make in Seattle", { role: "nurse", kind: "paid", loc: "WA", near: "Seattle" }],
  ["bay area at least 80k", { loc: "CA", near: "Oakland", min: 80000 }],
  ["Pittsburgh, PA first-year teacher", { loc: "PA", near: "Pittsburgh", exp: 0 }],
  ["PhD in Ohio with 40 years", { loc: "OH", degree: "d", exp: 99 }],
  ["master's plus 30 credits in Connecticut, 17 years", { loc: "CT", degree: "m30", exp: 15 }],
  ["bachelor's and 15 years in Kentucky", { loc: "KY", degree: "b", exp: 15 }],
  ["middle school math near Pittsburgh", { role: "math", grades: "middle", loc: "PA", near: "Pittsburgh" }],
  ["3rd grade teacher in Tulsa", { role: "teacher", grades: "elem", loc: "OK", near: "Tulsa" }],
  ["assistant principals in Texas", { role: "asstprincipal", loc: "TX", grades: "" }],
  ["school psychologist, Seattle", { role: "psychologist", loc: "WA" }],
  ["high school English in Pennsylvania", { role: "english", grades: "high", loc: "PA" }],
  ["kindergarten teacher near Houston", { role: "teacher", grades: "prek", loc: "TX", near: "Houston" }],
  ["literacy coach in Georgia", { role: "coach", loc: "GA" }],
  ["math coach", { role: "coach" }],
  ["inclusion teacher", { role: "sped" }],
  ["resource teachers in Texas", { role: "sped", loc: "TX" }],
  ["teacher of the deaf", { role: "sped" }],
  ["principals and assistant principals in Ohio", { role: "prinap", loc: "OH" }],
  ["computer science teacher", { role: "cte" }],
  ["elementary classroom teacher in Georgia", { role: "elemclass", loc: "GA" }],
  ["AP salary at a high school", { role: "asstprincipal" }],
  ["AP biology teacher", { role: "science" }],
  ["5 years, West Virginia", { loc: "WV", exp: 5, near: "" }],
];
test.each(cases)("%s", async (q, want) => {
  expect((await ask(q, states, index, async (s) => load(`s/${s}`))).filters).toMatchObject(want);
});
test("everyday words that are also towns don't set a place", async () => {
  for (const q of ["how much do reading specialists make", "orange juice", "pay for mobile speech therapists", "independence day pay", "teachers with a paradise of benefits"]) expect((await run(q)).filters.loc, q).toBe("us");
});
test("a sentence with no filter in it sets nothing", async () => {
  expect((await run("how do I cook rice")).said).toEqual([]);
  expect((await run("best pay")).said).toEqual([]);
});
