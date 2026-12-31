import type { Band, Degree, District, Filters, PaidCell, PaidDegree, PaidRole, Posted, Role, StaffRole, StateData } from "./types";

export const DEFAULTS: Filters = {
  loc: "us", near: "", county: "", district: "", school: "", role: "teacher", degree: "", min: 0, exp: 10, kind: "", metric: "avg",
};

export const ROLES: Record<Role, string> = {
  teacher: "Teacher", sped: "Special ed teacher", biling: "Bilingual teacher", counselor: "Counselor", librarian: "Librarian", nurse: "Nurse",
};

/** Lowest to highest, as schedules stack them. */
export const DEGREES: Record<Degree, string> = {
  b: "Bachelor's", b30: "Bachelor's + 30 credits", m: "Master's", m30: "Master's + 30 credits", s: "Specialist", d: "Doctorate",
};
const LADDER = Object.keys(DEGREES) as Degree[];

export const TOP = 99;
/** Years the posted schedules are read at. Matches YEARS in scripts/build_data.py. */
export const STEPS = [0, 3, 5, 8, 10, 15, 20, 25, 30, TOP];
export const stepText = (y: number) => (y === 0 ? "New" : y === TOP ? "Top" : String(y));
export const stepWords = (y: number) => (y === 0 ? "Starting" : y === TOP ? "Top step" : `${y} years`);
/** The bands states report paid figures in, and a year inside each. */
export const BANDS: Band[] = ["0", "1-5", "6-10", "11-20", "21-30", "31+"];
export const BAND_YEARS = [0, 3, 10, 15, 25, TOP];
export const bandOf = (y: number): Band => (y < 0 ? "All" : BANDS[y === 0 ? 0 : y <= 5 ? 1 : y <= 10 ? 2 : y <= 20 ? 3 : y <= 30 ? 4 : 5]);
export const bandText = (b: Band) => (b === "0" ? "New" : b.replace("-", "–"));
export const bandWords = (b: Band) => (b === "All" ? "All years" : b === "0" ? "New" : `${bandText(b)} years`);

/** The level asked for, or the closest one below it that has figures. */
function ladder<T>(want: Degree, get: (d: Degree) => T | undefined): { found: T; exact: boolean; degree: Degree } | null {
  for (let i = LADDER.indexOf(want); i >= 0; i--) {
    const found = get(LADDER[i]);
    if (found) return { found, exact: LADDER[i] === want, degree: LADDER[i] };
  }
  return null;
}

export const RAMP = ["#d5eff8", "#b3e0f1", "#93cee8", "#77bbdd", "#5aa7d1"];
export const CUTS = { avg: [60000, 66000, 74000, 86000], st: [43000, 46000, 49000, 54000] };
export const shade = (v: number, m: "avg" | "st") => CUTS[m].filter((c) => v >= c).length;

export const usd = (n: number | null | undefined) => (n == null ? "–" : "$" + Math.round(n).toLocaleString("en-US"));
export const kay = (n: number) => "$" + (n / 1000).toFixed(1) + "k";
export const yearText = (y: string) => y.replace("-", "–");

/** Special ed and bilingual teachers sit on the teacher schedule. */
export const staffRole = (r: Role): StaffRole => (r === "sped" || r === "biling" ? "teacher" : r);

export type Figure = {
  pay: number;
  guess: boolean; // shown with ≈
  lo: number | null;
  hi: number | null;
  year: string;
  degree?: Degree; // the lane a posted figure came from
  staff?: number | null;
};

export function postedLane(p: Posted, degree: Filters["degree"]) {
  return ladder(degree || "b", (d) => p[d])!;
}
export function postedFigure(p: Posted | undefined, exp: number, degree: Filters["degree"]): Figure | null {
  if (!p) return null;
  const lane = postedLane(p, degree), steps = lane.found;
  const at = Math.max(STEPS.indexOf(exp), 0), pay = steps[at];
  if (pay == null) return null;
  const f = p.f ?? "";
  const middle = at > 0 && at < STEPS.length - 1;
  const guess = !lane.exact || (lane.degree === "b" && f.includes("l")) || (middle && f.includes("s"));
  return { pay, guess, lo: steps[0], hi: steps[STEPS.length - 1], year: p.y, degree: lane.degree };
}

/** Paid figures for a level of education. Only posted schedules split out credits. */
export function paidCells(r: PaidRole, degree: Filters["degree"]) {
  if (!degree) return r.a && { cells: r.a, exact: true };
  if (!hasDegrees(r)) return r.a && { cells: r.a, exact: false };
  const same: Partial<Record<Degree, PaidDegree>> = { b30: "b", m30: "m" };
  const cells = r[same[degree] ?? (degree as PaidDegree)];
  return cells && { cells, exact: !same[degree] };
}
export function paidFigure(d: District, role: StaffRole, exp: number, degree: Filters["degree"]): Figure | null {
  const r = d.a?.[role];
  const got = r && paidCells(r, degree);
  const cell: PaidCell | undefined = got?.cells[bandOf(exp)];
  if (!got || !cell) return null;
  let [lo, hi]: (number | null)[] = [cell[2] ?? null, cell[3] ?? null];
  if (lo == null) {
    const all = BANDS.flatMap((b) => got.cells[b]?.[0] ?? []);
    if (all.length > 1) [lo, hi] = [Math.min(...all), Math.max(...all)];
  }
  return { pay: cell[0], guess: !got.exact, lo, hi, year: d.ay ?? "", staff: cell[1] };
}
const hasDegrees = (r: PaidRole) => !!(r.b || r.m || r.s || r.d);

/** What one state can answer for a role, so the filters only offer what exists. */
export type Offers = {
  posted: number; // districts with a schedule
  paid: number; // districts with paid figures
  steps: boolean[]; // which years-taught buttons a posted list can fill
  bands: boolean[]; // the same for paid figures
  degrees: boolean;
};
export function offers(s: StateData, role: Role): Offers {
  const r = staffRole(role);
  let posted = 0, paid = 0, degrees = false;
  const steps = STEPS.map(() => 0), bands = BANDS.map(() => 0);
  const schedules = s.districts.flatMap((d) => d.p?.[r] ?? []);
  if (!schedules.length && s.statewide?.[r]) schedules.push(s.statewide[r]);
  for (const p of schedules) {
    posted++;
    p.b.forEach((v, i) => { if (v != null) steps[i]++; });
  }
  for (const d of s.districts) {
    const a = d.a?.[r];
    if (!a) continue;
    paid++;
    BANDS.forEach((b, i) => { if (a.a?.[b]) bands[i]++; });
    degrees ||= hasDegrees(a);
  }
  // A step only a handful of districts report would hide everyone else.
  return { posted, paid, degrees, steps: steps.map((n) => n * 10 > posted), bands: bands.map((n) => n > 0) };
}

/** The chosen years if this list has them, else the closest it does have. */
export function nearest(exp: number, years: number[], has: boolean[]): number {
  const from = Math.max(exp, 0);
  const open = years.filter((_, i) => has[i]);
  return open.sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b)[0] ?? -1;
}

/** Posted schedules answer first unless paid figures cover far more districts. */
export function pickKind(f: Filters, o: Offers): "posted" | "paid" {
  if (f.kind && o[f.kind]) return f.kind;
  if (!o.paid) return "posted";
  return o.posted * 2 >= o.paid ? "posted" : "paid";
}

export const NEAR_MILES = 30;
export function miles(ax: number, ay: number, bx: number, by: number) {
  const r = Math.PI / 180;
  const h = Math.sin(((by - ay) * r) / 2) ** 2 + Math.cos(ay * r) * Math.cos(by * r) * Math.sin(((bx - ax) * r) / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(h));
}

/** "Dallas, TX" sits where its districts' offices are, weighted by schools. */
export function cityCenter(districts: { t?: string; x?: number | null; y?: number | null; z?: number }[], city: string): [number, number] | null {
  let w = 0, x = 0, y = 0;
  for (const d of districts) {
    if (d.x == null || d.y == null || d.t?.toLowerCase() !== city.toLowerCase()) continue;
    const k = (d.z ?? 0) + 1;
    w += k; x += d.x * k; y += d.y * k;
  }
  return w ? [x / w, y / w] : null;
}

export type Hit = { d: District; f: Figure; third: 0 | 1 | 2 };
export type View = {
  kind: "posted" | "paid";
  exp: number; // the years actually shown
  hits: Hit[]; // highest pay first
  place: District[]; // everything inside the chosen place
  offers: Offers;
};

/** Which third a pay sits in. Equal pay shares its middle rank, so a big tie can't all be "top". */
export function thirdOf(sorted: number[]): (pay: number) => 0 | 1 | 2 {
  const first = new Map<number, number>(), last = new Map<number, number>();
  sorted.forEach((p, i) => { if (!first.has(p)) first.set(p, i); last.set(p, i); });
  return (p) => {
    const at = ((first.get(p) ?? 0) + (last.get(p) ?? 0) + 1) / 2 / (sorted.length || 1);
    return at <= 1 / 3 ? 2 : at <= 2 / 3 ? 1 : 0;
  };
}

export function view(s: StateData, f: Filters): View {
  const o = offers(s, f.role);
  const kind = pickKind(f, o);
  const role = staffRole(f.role);
  const exp = kind === "posted" ? nearest(f.exp, STEPS, o.steps)
    : f.exp < 0 ? -1 : o.bands[BANDS.indexOf(bandOf(f.exp))] ? f.exp : nearest(f.exp, BAND_YEARS, o.bands);
  let place = s.districts;
  if (f.district) place = place.filter((d) => d.i === f.district);
  else if (f.near) {
    const c = cityCenter(place, f.near);
    if (c) place = place.filter((d) => d.x != null && d.y != null && miles(c[0], c[1], d.x, d.y) <= NEAR_MILES);
  } else if (f.county) place = place.filter((d) => d.c === f.county);
  const found = place.flatMap((d) => {
    const fig = kind === "posted" ? postedFigure(d.p?.[role], exp, f.degree) : paidFigure(d, role, exp, f.degree);
    return fig && fig.pay >= f.min ? [{ d, f: fig }] : [];
  });
  found.sort((a, b) => b.f.pay - a.f.pay || a.d.n.localeCompare(b.d.n));
  const thirds = thirdOf(found.map((h) => h.f.pay));
  return { kind, exp, place, offers: o, hits: found.map((h) => ({ ...h, third: thirds(h.f.pay) })) };
}

export const THIRDS = [RAMP[0], RAMP[2], RAMP[4]];

export function yearRange(years: string[]) {
  const u = [...new Set(years.filter(Boolean))].sort();
  return u.length < 2 ? yearText(u[0] ?? "") : `${yearText(u[0])} to ${yearText(u[u.length - 1])}`;
}
