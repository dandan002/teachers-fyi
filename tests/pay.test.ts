import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { DEFAULTS, nearest, thirdOf, paidFigure, postedFigure, view, yearRange } from "@/lib/pay";
import { fromQuery, toQuery } from "@/lib/url";
import type { District, StateData } from "@/lib/types";

const load = (s: string): StateData => JSON.parse(readFileSync(`public/data/d/${s}.json`, "utf8"));
const states: { a: string }[] = JSON.parse(readFileSync("public/data/states.json", "utf8"));
const p = { y: "2026-27", b: [50, 55, 60, 65, 70].map((n) => n * 1000), u: "x" };

test("a missing master's lane falls back to bachelor's and says so", () => {
  expect(postedFigure(p, 2, "m")).toMatchObject({ pay: 60000, guess: true });
  expect(postedFigure({ ...p, m: [52, 57, 62, 67, 72].map((n) => n * 1000) }, 2, "m")).toMatchObject({ pay: 62000, guess: false });
});
test("missing steps stay missing", () => {
  expect(postedFigure({ ...p, b: [50000, null, null, null, 70000] }, 2, "")).toBeNull();
});
test("years read off step order are marked, first and top are not", () => {
  const s = { ...p, f: "s" };
  expect(postedFigure(s, 2, "")!.guess).toBe(true);
  expect(postedFigure(s, 0, "")!.guess).toBe(false);
  expect(postedFigure(s, 4, "")!.guess).toBe(false);
});
test("a lone librarian still counts", () => {
  const d: District = { i: "1", n: "A", ay: "2025-26", a: { librarian: { a: { All: [61000, 1] } } } };
  expect(paidFigure(d, "librarian", -1, "")).toMatchObject({ pay: 61000, staff: 1 });
});
test("near a city keeps districts within 30 miles, best paid first", () => {
  const v = view(load("TX"), { ...DEFAULTS, loc: "TX", near: "Dallas" });
  const names = v.hits.map((h) => h.d.n);
  expect(names).toContain("Plano ISD");
  expect(names).not.toContain("Houston ISD");
  expect(v.hits.every((h, i) => !i || v.hits[i - 1].f.pay >= h.f.pay)).toBe(true);
});
test("one list never mixes posted and paid", () => {
  const tx = load("TX");
  expect(view(tx, { ...DEFAULTS, loc: "TX", kind: "posted" }).hits.length).toBeLessThan(200);
  expect(view(tx, { ...DEFAULTS, loc: "TX", kind: "paid" }).hits.length).toBeGreaterThan(900);
});
test("filters survive the address bar, and junk in it is ignored", () => {
  const f = { ...DEFAULTS, loc: "TX", near: "Dallas", role: "sped" as const, exp: -1, min: 69000 };
  expect(fromQuery(toQuery(f, "hi"), ["TX"])).toEqual({ f, q: "hi" });
  expect(fromQuery("?loc=zz&role=toString&exp=9&min=-4&kind=x", ["TX"]).f).toEqual(DEFAULTS);
});
test("year ranges", () => {
  expect(yearRange(["2025-26", "2023-24", "2025-26"])).toBe("2023–24 to 2025–26");
  expect(yearRange(["2025-26"])).toBe("2025–26");
});
test("the shipped data holds sensible pay, a source for every figure, and no extra fields", () => {
  for (const { a } of states) {
    const s = load(a);
    for (const d of s.districts) {
      expect(Object.keys(d).every((k) => "i n c t x y z p a ay".split(" ").includes(k))).toBe(true);
      if (d.a) expect(s.paidUrl, a).toMatch(/^https?:/);
      for (const r of Object.values(d.p ?? {})) {
        expect(r.u, d.n).toMatch(/^https?:/);
        for (const n of [...r.b, ...(r.m ?? [])]) if (n != null) expect(n >= 25000 && n <= 260000, d.n).toBe(true);
      }
    }
  }
});
test("years a state doesn't publish fall to the closest it does", () => {
  expect(nearest(2, [true, false, false, false, true])).toBe(0);
  expect(nearest(0, [false, true, true, true, true])).toBe(1);
  expect(nearest(2, [false, false, false, false, false])).toBe(-1);
  for (const { a } of states) {
    const s = load(a);
    if (s.districts.length) expect(view(s, { ...DEFAULTS, loc: a }).hits.length, a).toBeGreaterThan(0);
  }
});
test("a big tie at the bottom is not the top third", () => {
  const t = thirdOf([50, 48, 40, 40, 40, 40, 40, 40]);
  expect([t(50), t(48), t(40)]).toEqual([2, 2, 1]);
  const m = thirdOf([6, 5, 4, 3, 2, 1]);
  expect([6, 5, 4, 3, 2, 1].map(m)).toEqual([2, 2, 1, 1, 0, 0]);
  expect(thirdOf([5])(5)).toBe(1);
});
