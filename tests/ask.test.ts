import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { ask } from "@/lib/ask";
import type { Filters } from "@/lib/types";

const load = (p: string) => JSON.parse(readFileSync(`public/data/${p}.json`, "utf8"));
const states = load("states"), index = load("index");
const run = (q: string) => ask(q, states, index, async (s) => load(`s/${s}`));

const cases: [string, Partial<Filters>][] = [
  ["Special ed near Dallas, ten years in", { role: "sped", loc: "TX", near: "Dallas", exp: 2 }],
  ["Special ed near Dallas, ten years in, over $69k", { min: 69000, near: "Dallas" }],
  ["Which states pay new teachers best?", { loc: "us", metric: "st" }],
  ["What does Plano East pay with a master's?", { loc: "TX", degree: "m", district: "4835100" }],
  ["librarians in Philadelphia with 25 years", { role: "librarian", loc: "PA", near: "Philadelphia", exp: 3 }],
  ["Collin County teachers", { loc: "TX", county: "Collin County" }],
  ["teacher pay in California", { loc: "CA", near: "", district: "" }],
  ["counselors in New York", { loc: "NY", near: "", role: "counselor" }],
  ["Fresno Unified starting pay", { loc: "CA", district: "0614550", exp: 0 }],
  ["what do nurses actually make in Seattle", { role: "nurse", kind: "paid", loc: "WA", near: "Seattle" }],
  ["bay area at least 80k", { loc: "CA", near: "Oakland", min: 80000 }],
  ["Pittsburgh, PA first-year teacher", { loc: "PA", near: "Pittsburgh", exp: 0 }],
  ["5 years, West Virginia", { loc: "WV", exp: 1, near: "" }],
];
test.each(cases)("%s", async (q, want) => {
  expect((await ask(q, states, index, async (s) => load(`s/${s}`))).filters).toMatchObject(want);
});
test("a sentence with no filter in it sets nothing", async () => {
  expect((await run("how do I cook rice")).said).toEqual([]);
  expect((await run("best pay")).said).toEqual([]);
});
