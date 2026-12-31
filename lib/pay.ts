import type { Band, District, Filters, PaidCell, PaidDegree, PaidRole, Posted, Role, StaffRole, StateData } from "./types";

export const DEFAULTS: Filters = {
  loc: "us", near: "", county: "", district: "", school: "", role: "teacher", degree: "", min: 0, exp: 2, kind: "", metric: "avg",
};

export const ROLES: Record<Role, string> = {
  teacher: "Teacher", sped: "Special ed teacher", biling: "Bilingual teacher", counselor: "Counselor", librarian: "Librarian", nurse: "Nurse",
};

export const STEPS = ["New", "5", "10", "20", "Top"];
export const STEP_WORDS = ["Starting", "5 years", "10 years", "20 years", "Top step"];
/** The years-taught buttons, matched to the bands states report. */
export const BANDS: Band[] = ["0", "1-5", "6-10", "11-20", "31+"];
export const ALL_BANDS: Band[] = ["0", "1-5", "6-10", "11-20", "21-30", "31+"];
export const bandWords = (b: Band) => (b === "All" ? "All years" : b === "0" ? "New" : `${b.replace("-", "–")} years`);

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
  staff?: number | null;
};

export function postedFigure(p: Posted | undefined, exp: number, degree: Filters["degree"]): Figure | null {
  if (!p) return null;
  const steps = degree === "m" && p.m ? p.m : p.b;
  const pay = steps[Math.max(exp, 0)];
  if (pay == null) return null;
  const middle = exp > 0 && exp < 4;
  const f = p.f ?? "";
  const guess = (degree === "m" && !p.m) || (steps === p.b && f.includes("l")) || (middle && f.includes("s"));
  return { pay, guess, lo: steps[0], hi: steps[4], year: p.y };
}

export function paidFigure(d: District, role: StaffRole, exp: number, degree: Filters["degree"]): Figure | null {
  const r = d.a?.[role];
  if (!r) return null;
  const want: PaidDegree = degree || "a";
  const cells = r[want] ?? (hasDegrees(r) ? undefined : r.a);
  const cell: PaidCell | undefined = cells?.[exp < 0 ? "All" : BANDS[exp]];
  if (!cells || !cell) return null;
  let [lo, hi]: (number | null)[] = [cell[2] ?? null, cell[3] ?? null];
  if (lo == null) {
    const all = ALL_BANDS.flatMap((b) => cells[b]?.[0] ?? []);
    if (all.length > 1) [lo, hi] = [Math.min(...all), Math.max(...all)];
  }
  return { pay: cell[0], guess: cells !== r[want], lo, hi, year: d.ay ?? "", staff: cell[1] };
}
const hasDegrees = (r: PaidRole) => !!(r.b || r.m);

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
export function nearest(exp: number, has: boolean[]): number {
  if (exp >= 0 && has[exp]) return exp;
  const from = Math.max(exp, 0);
  const open = has.flatMap((ok, i) => (ok ? [i] : []));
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
  const exp = kind === "posted" ? nearest(f.exp, o.steps) : f.exp < 0 ? -1 : nearest(f.exp, o.bands);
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
