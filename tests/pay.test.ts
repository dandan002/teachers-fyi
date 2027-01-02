import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { bandOf, bandsOf, yearIn, DEFAULTS, GRADES, ROLES, nearest, ownFigure, paidKind, paidSource, rolePlaces, thirdOf, usd, yearText, paidFigure, postedFigure, view, yearRange, statedPlaces } from "@/lib/pay";
import { fromQuery, toQuery } from "@/lib/url";
import { laneOf, payAt, rowFor, toggle } from "@/lib/schedule";
import type { Detail, Full, Role, RolePlaces, StaffRole, StateRow, Sheet, District, StateData } from "@/lib/types";

const load = (s: string): StateData => JSON.parse(readFileSync(`public/data/d/${s}.json`, "utf8"));
const states: { a: string }[] = JSON.parse(readFileSync("public/data/states.json", "utf8"));
const p = { y: "2026-27", b: [50, 53, 55, 58, 60, 62, 65, 66, 67, 70].map((n) => n * 1000), u: "x" };

test("a missing master's lane falls back to bachelor's and says so", () => {
  expect(postedFigure(p, 10, "m")).toMatchObject({ pay: 60000, guess: true });
  expect(postedFigure({ ...p, m: [52, 55, 57, 60, 62, 64, 67, 68, 69, 72].map((n) => n * 1000) }, 10, "m")).toMatchObject({ pay: 62000, guess: false });
});
test("missing steps stay missing", () => {
  expect(postedFigure({ ...p, b: [50000, ...Array(8).fill(null), 70000] }, 10, "")).toBeNull();
});
test("years read off step order are marked, first and top are not", () => {
  const s = { ...p, f: "s" };
  expect(postedFigure(s, 10, "")!.guess).toBe(true);
  expect(postedFigure(s, 0, "")!.guess).toBe(false);
  expect(postedFigure(s, 99, "")!.guess).toBe(false);
});
test("a lone librarian still counts", () => {
  const d: District = { i: "1", n: "A", ay: "2025-26", a: { librarian: { a: { All: [61000, 1] } } } };
  expect(paidFigure(d, { ...DEFAULTS, role: "librarian" }, -1)).toMatchObject({ pay: 61000, staff: 1 });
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
  expect(fromQuery("?loc=zz&role=toString&exp=77&min=-4&kind=x", ["TX"]).f).toEqual(DEFAULTS);
});
test("year ranges", () => {
  expect(yearRange(["2025-26", "2023-24", "2025-26"])).toBe("2023–24 to 2025–26");
  expect(yearRange(["2025-26"])).toBe("2025–26");
});
test("the shipped data holds sensible pay, a source for every figure, and no extra fields", () => {
  for (const { a } of states) {
    const s = load(a);
    for (const d of s.districts) {
      expect(Object.keys(d).every((k) => "i n c t x y z p a ay au an o l".split(" ").includes(k))).toBe(true);
      if (d.a) expect(d.au ?? s.paidUrl, a).toMatch(/^https?:/);
      for (const r of Object.values(d.p ?? {})) {
        expect(r.u, d.n).toMatch(/^https?:/);
        for (const n of [r.b, r.b30, r.m, r.m30, r.s, r.d].flatMap((x) => x ?? [])) if (n != null) expect(n >= 25000 && n <= 260000, d.n).toBe(true);
      }
    }
  }
});
test("years a state doesn't publish fall to the closest it does", () => {
  const y = [0, 5, 10, 20, 99];
  expect(nearest(10, y, [true, false, false, false, true])).toBe(0);
  expect(nearest(0, y, [false, true, true, true, true])).toBe(5);
  expect(nearest(10, y, [false, false, false, false, false])).toBe(-1);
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
test("a level with no lane shows the closest one below, marked", () => {
  const m = p.b.map((n) => n + 2000);
  expect(postedFigure({ ...p, m }, 0, "d")).toMatchObject({ pay: 52000, guess: true, degree: "m" });
  expect(postedFigure({ ...p, m, d: p.b.map((n) => n + 5000) }, 0, "d")).toMatchObject({ pay: 55000, guess: false });
});
test("every lane has one figure per step, and never falls", () => {
  for (const { a } of states) for (const d of load(a).districts) for (const r of Object.values(d.p ?? {}))
    for (const v of [r.b, r.b30, r.m, r.m30, r.s, r.d]) if (v) {
      const known = v.filter((n) => n != null);
      expect(v.length, d.n).toBe(10);
      expect(known, d.n).toEqual([...known].sort((x, y) => x - y));
    }
});
const detail = (a: string, code: string): Detail => JSON.parse(readFileSync(`public/data/r/${a}-${code}.json`, "utf8"));
test("subjects and grades come from the state's own split", () => {
  const f = { ...DEFAULTS, loc: "PA", role: "math" as const };
  const math = view(load("PA"), f, detail("PA", "math"));
  expect(math.kind).toBe("paid");
  expect(math.hits.length).toBeGreaterThan(400);
  expect(math.hits.some((h) => h.f.guess)).toBe(false);
  const both = view(load("PA"), { ...f, grades: "middle" }, detail("PA", "math"));
  expect(both.exp).toBe(-1); // subject with grades has no years
  expect(both.hits.length).toBeGreaterThan(200);
});
test("all-teacher pay never stands in for one subject", () => {
  const f = { ...DEFAULTS, loc: "TX", role: "sped" as const };
  expect(view(load("TX"), f)).toMatchObject({ kind: "paid", hits: [] });
  expect(view(load("TX"), { ...f, role: "teacher", grades: "elem" }).hits).toEqual([]);
  expect(view(load("TX"), { ...f, kind: "posted" }).hits.length).toBeGreaterThan(0); // the shared schedule, when asked
});
test("every state has an average, ours where the data covers it and somebody else's, named, where it doesn't", () => {
  const rows = states as unknown as StateRow[], of = (a: string) => rows.find((s) => s.a === a)!;
  expect(rows.length).toBe(51);
  expect(of("GA").avg?.x).toBe(1);
  for (const a of ["PA", "WA", "NJ", "TX", "CA"]) expect(of(a).avg, a).toMatchObject({ by: "teachers" });
  for (const a of ["OH", "NY"]) expect(of(a).avg?.g, a).toBe(1); // no staff counts, or medians
  for (const s of rows) expect(s.avg, s.a).toBeDefined();
  for (const s of rows) if (s.avg!.by === "state") { expect(s.avg!.w && s.avg!.note, s.a).toBeTruthy(); expect(s.avg!.u, s.a).toMatch(/^https:/); }
  for (const a of ["IL", "IN", "HI"]) expect(of(a).avg, a).toMatchObject({ by: "state", g: 1, x: 1 }); // Census survey
  for (const a of ["CO", "CT", "MI", "NE", "RI"]) expect(of(a).avg, a).toMatchObject({ by: "teachers", g: 1, x: 1 }); // federal finance data
  for (const a of ["MO", "CT", "WY"]) expect(of(a).st, a).toBeUndefined();
  expect(of("TX").st).toBeUndefined(); // schedules cover under half its schools
  for (const s of rows) for (const p of [s.avg, s.st]) if (p) { expect(p.v, s.a).toBeGreaterThan(35000); expect(p.v, s.a).toBeLessThan(130000); expect(p.y.length).toBeGreaterThan(0); }
});
test("the state's own figure sits beside staff records, each with its year", () => {
  const nj = load("NJ"), f = { ...DEFAULTS, loc: "NJ" };
  const d = nj.districts.find((x) => x.i === "3400750")!;
  expect(ownFigure(nj, d, f)).toBe(`State-published median: ${usd(d.o!.teacher)} in ${yearText(nj.own!.y)}`);
  expect(paidSource(nj, d, f).y).toBe(d.ay);
  expect(ownFigure(nj, d, { ...f, role: "sped" })).toBeNull();
  const admin = view(nj, { ...f, role: "admin" }, detail("NJ", "admin"));
  expect(admin.hits.length).toBeGreaterThan(600);
  expect(admin.hits.every((h) => h.f.year === nj.own!.y)).toBe(true);
  expect(load("WI").districts.filter((x) => x.o).length).toBeGreaterThan(400);
});
test("one role across the country ranks only places with it, and extra pay last", () => {
  const place = (id: string, x?: 1) => ({ id, n: id, a: id, y: "2025-26", note: "", x });
  const p = { places: [place("GA", 1), place("PA"), place("WA")], published: {}, stated: {}, pay: { sped: { "": { GA: [90000, 5], PA: [70000, 5], WA: [80000, 5] }, "d:m": { PA: [75000, 2] } } } } as RolePlaces;
  const ids = (patch: object) => rolePlaces(p, { ...DEFAULTS, role: "sped", ...patch }).map((r) => r.place.id);
  expect(ids({})).toEqual(["WA", "PA", "GA"]);
  expect(ids({ degree: "m" })).toEqual(["PA"]);
  expect(ids({ min: 85000 })).toEqual(["GA"]);
  expect(ids({ degree: "m", grades: "elem" })).toEqual([]); // never a wider figure in its place
  expect(ids({ role: "math" })).toEqual([]);
});
test("a role nobody reports shows nothing", () => {
  expect(view(load("OH"), { ...DEFAULTS, loc: "OH", role: "principal" }).hits).toEqual([]);
});
test("each place's own page has every role it is listed for", () => {
  const p = JSON.parse(readFileSync("public/data/places.json", "utf8")) as RolePlaces;
  expect(p.places.map((x) => x.id)).toEqual(["PA", "WA", "OK", "ND", "GA", "NYC", "CHI", "WI", "NJ", "MN", "DCPS", "HCPSS", "MNPS", "SPFMA", "WORC"]);
  for (const [role, by] of Object.entries(p.pay)) for (const id of Object.keys(by[""] ?? {})) {
    const a = p.places.find((x) => x.id === id)!.a, s = load(a);
    expect(!!s.detail?.[role as Role] || s.districts.some((d) => d.a?.[role as StaffRole] ?? d.l?.a?.[role as StaffRole]), `${id} ${role}`).toBe(true);
  }
});
test("every detail file belongs to a known district and filter", () => {
  for (const { a } of states) {
    const s = load(a), ids = new Set(s.districts.map((d) => d.i));
    for (const code of Object.keys(s.detail ?? {})) {
      expect(Object.hasOwn(ROLES, code), code).toBe(true);
      for (const [id, by] of Object.entries(detail(a, code))) {
        if (!ids.has(id)) throw new Error(`${a} ${code} ${id}`);
        for (const g of Object.keys(by)) if (g && !Object.hasOwn(GRADES, g)) throw new Error(g);
      }
    }
  }
});
const sheet: Sheet = { y: "2026-27", u: "x", yrs: 1, r: ["0", "1", "2", "5", "10"], l: [["BA", [50, 51, 52, null, null]], ["MA", [55, 56, 57, 60, 65]]] };
test("a lane that stops early keeps paying its last step", () => {
  expect(payAt(sheet.l[0][1], 4)).toBe(52);
  expect(rowFor(sheet, 8)).toBe(3);
  expect(rowFor({ ...sheet, yrs: undefined }, 3)).toBe(3);
  expect(rowFor(sheet, 99)).toBe(4);
});
test("degree extras replace each other, stipends add up", () => {
  const n = ["Master's", "Doctorate", "Bilingual", "Special education (local)"];
  expect(toggle([0, 2], 1, n)).toEqual([2, 1]);
  expect(toggle([0], 3, n)).toEqual([0, 3]);
  expect(toggle([0], 0, n)).toEqual([]);
});
test("every posted figure on the map is on that district's printed schedule", () => {
  let n = 0;
  for (const { a } of states) {
    const full: Record<string, Full> = JSON.parse(readFileSync(`public/data/f/${a}.json`, "utf8"));
    for (const d of load(a).districts) for (const [role, p] of Object.entries(d.p ?? {})) {
      let s = full[d.i]?.s?.[role as "teacher"];
      if (!s && a === "OK") s = full["*"].s!.teacher; // on the state minimum
      if (s === "teacher") s = full[d.i].s!.teacher;
      if (!s || s === "teacher") throw new Error(`${a} ${d.n} ${role} has no printed schedule`);
      const pays = new Set(s.l.flatMap(([, v]) => v));
      for (const v of [p.b, p.m, p.b30, p.m30, p.s, p.d]) for (const x of v ?? []) if (x != null && !pays.has(x)) throw new Error(`${d.n} ${x}`);
      if (p.b[0] != null && p.b[0] !== s.l[laneOf(s, p.b)][1].find((x) => x != null) && !s.l[laneOf(s, p.b)][1].includes(p.b[0])) throw new Error(d.n);
      n++;
    }
  }
  expect(n).toBeGreaterThan(2000);
});

test("Louisiana answers by years or by education, and says all years when asked for both", () => {
  const la = JSON.parse(readFileSync("public/data/d/LA.json", "utf8"));
  const f = { ...DEFAULTS, loc: "LA", kind: "paid" as const };
  const years = view(la, { ...f, exp: 25 });
  expect(years.exp).toBe(25);
  expect(years.hits.length).toBe(69);
  const both = view(la, { ...f, exp: 10, degree: "m30" });
  expect(both.exp).toBe(-1);
  expect(both.hits.filter((h) => h.f.guess).length).toBe(1); // no such figure there, so its master's one stands in
  expect(view(la, { ...f, exp: 99 }).hits.length).toBe(69); // its last band, from 21 years up
});

test("a job with no years picked covers every district's staff, and plain teacher opens at ten years", () => {
  const mn = load("MN"), nurse = { ...DEFAULTS, loc: "MN", role: "nurse" as const };
  expect(view(mn, nurse).exp).toBe(-1);
  expect(view(mn, nurse).hits.length).toBeGreaterThan(150);
  expect(view(mn, { ...nurse, exp: 10 }).exp).toBe(10);
  expect(view(load("TX"), { ...DEFAULTS, loc: "TX", kind: "paid" }).exp).toBe(10);
  expect(view(load("TX"), { ...DEFAULTS, loc: "TX", kind: "posted", exp: -1 }).exp).toBe(10);
});

test("the national note names every state with its own figures for a job, New York beyond the city included", () => {
  const { published } = JSON.parse(readFileSync("public/data/places.json", "utf8"));
  for (const r of ["counselor", "librarian", "nurse"]) for (const a of ["TX", "DE", "ID"]) expect(published[r], r).toContain(a);
  for (const r of ["nurse", "psychologist", "socialworker"]) expect(published[r], r).toContain("NY");
  expect(published.nurse).not.toContain("MN");
});

test("New York answers by education and years together, in its own five-year groups", () => {
  const ny = load("NY"), f = { ...DEFAULTS, loc: "NY", kind: "paid" as const };
  expect(view(ny, f).exp).toBe(-1); // no education picked, so only all years
  const m = view(ny, { ...f, degree: "m", exp: 20 });
  expect(m.exp).toBe(20);
  expect(m.hits.length).toBeGreaterThan(700);
  expect(view(ny, { ...f, degree: "m", exp: -1 }).hits.length).toBeGreaterThan(700); // it has no all-years figure by education
  expect(bandOf(20, bandsOf(ny))).toBe("16-20");
  expect(bandOf(20)).toBe("11-20");
  for (const s of [null, ny, load("LA")]) for (const b of bandsOf(s)) expect(bandOf(yearIn(b), bandsOf(s))).toBe(b);
});

test("New York City shows once, citywide, with its own source", () => {
  const city = load("NY").districts.filter((d) => /new york city/i.test(d.n));
  expect(city.map((d) => d.i)).toEqual(["3620580"]);
  expect(city[0].au).toMatch(/cityofnewyork/);
});

test("Georgia's figures say they include extra pay", () => {
  expect(load("GA").paidNote).toMatch(/including extra pay/);
});

test("statewide figures for other jobs say who reports them, and never mix with the ranked ones", () => {
  const p = JSON.parse(readFileSync("public/data/places.json", "utf8")) as RolePlaces;
  for (const [role, by] of Object.entries(p.stated)) for (const [a, s] of Object.entries(by)) {
    const id = `${role} ${a}`;
    expect(s.w && s.note, id).toBeTruthy();
    expect(s.u, id).toMatch(/^https:/);
    expect(s.v, id).toBeGreaterThan(40000); expect(s.v, id).toBeLessThan(180000);
    if (/survey/i.test(s.w!)) expect(s.g, id).toBe(1);
    expect(rolePlaces(p, { ...DEFAULTS, role: role as Role }).some((r) => r.place.id === a), id).toBe(false);
  }
  expect(p.stated.principal!.AK.y).toEqual(["2020-21"]);
  expect(statedPlaces(p, { ...DEFAULTS, role: "nurse", degree: "m" }, (a) => a)).toEqual([]);
});

test("Maryland's jobs land on its own districts, with their own source", () => {
  const md = load("MD"), f = { ...DEFAULTS, loc: "MD", role: "counselor" as const };
  expect(md.districts.length).toBe(25);
  expect(view(md, f).hits.length).toBe(25);
  expect(paidSource(md, undefined, f).note).toContain("October 2025");
});

test("Oregon's average is ours, from federal finance data, not its report card's", () => {
  const or = (JSON.parse(readFileSync("public/data/states.json", "utf8")) as StateRow[]).find((s) => s.a === "OR")!;
  expect(or.avg).toMatchObject({ by: "teachers", g: 1, x: 1, y: ["2022-23"] });
});

test("records from a salary notice aren't marked as estimates where the state's averages are", () => {
  const wy = load("WY"), f = { ...DEFAULTS, loc: "WY" };
  const sublette = view(wy, { ...f, kind: "paid" }).hits.find((h) => h.d.i === "5604860")!;
  expect(sublette.f).toMatchObject({ pay: 69693, guess: true });
  expect(ownFigure(wy, sublette.d, f)).toContain("Median in its staff records: $77,520");
  const weston = wy.districts.find((d) => d.i === "5604830")!;   // no state figure, so its median stays out of the averages
  expect(view(wy, { ...f, district: weston.i, kind: "paid" }).hits).toEqual([]);
  expect(ownFigure(wy, weston, f)).toContain("$57,900");
  const nurses = view(wy, { ...f, role: "nurse" }).hits;
  expect(nurses.map((h) => h.f.pay).sort()).toEqual([41966, 65240]);
  expect(nurses.some((h) => h.f.guess)).toBe(false);
});

test("a district's own staff records keep their own source and never join a list of state averages", () => {
  const md = load("MD"), howard = md.districts.find((d) => d.n === "Howard")!, f = { ...DEFAULTS, loc: "MD" };
  const teachers = view(md, { ...f, kind: "paid" });
  expect(teachers.hits.find((h) => h.d === howard)!.f.pay).toBe(howard.a!.teacher!.a!.All![0]);
  expect(ownFigure(md, howard, f)).toContain("Median in its staff records: $99,060");
  const nurse = { ...f, role: "nurse" as const };
  expect(view(md, nurse).hits.map((h) => h.d)).toEqual([howard]);
  expect(paidKind(md, nurse, null)).toBe("median");
  expect(paidSource(md, howard, nurse).url).toContain("hcpss");
  for (const a of ["IL", "TN"]) for (const d of load(a).districts) if (d.a) expect(d.au, d.n).toMatch(/^https:/);
});
