import type { Band, Degree, Detail, District, Filters, Grades, PaidCell, PaidDegree, PaidRole, Posted, Role, RolePlace, RolePlaces, StaffRole, StateData, StatePay, Subject } from "./types";

/** No years picked: see yearsFor. */
export const ANY_YEARS = -2;
export const DEFAULTS: Filters = {
  loc: "us", near: "", county: "", district: "", school: "", role: "teacher", grades: "", degree: "", min: 0, exp: ANY_YEARS, kind: "", metric: "avg", open: "",
};

const SUBJECTS: Record<Subject, string> = {
  elemclass: "Elementary classroom", sped: "Special ed teacher", biling: "Bilingual or ESL teacher", math: "Math teacher", science: "Science teacher",
  english: "English teacher", social: "Social studies teacher", languages: "World language teacher", arts: "Art or music teacher", pe: "PE or health teacher", cte: "Career and technical teacher",
};
export const ROLE_GROUPS: [string, Partial<Record<Role, string>>][] = [
  ["Teachers", { teacher: "Teacher", ...SUBJECTS }],
  ["Student support", {
    counselor: "Counselor", librarian: "Librarian", nurse: "Nurse", psychologist: "Psychologist", speech: "Speech pathologist",
    socialworker: "Social worker", ot: "Occupational therapist", pt: "Physical therapist", coach: "Instructional coach", reading: "Reading specialist", support: "Student support staff",
  }],
  ["Leaders", { principal: "Principal", asstprincipal: "Assistant principal", admin: "Administrator", prinap: "Principal or assistant principal" }],
];
export const ROLES = Object.assign({}, ...ROLE_GROUPS.map(([, r]) => r)) as Record<Role, string>;
export const GRADES: Record<Exclude<Grades, "">, string> = {
  prek: "Pre-K and K", elem: "Elementary", middle: "Middle", high: "High", secondary: "Middle and high",
};
export const isTeacher = (r: Role) => r === "teacher" || Object.hasOwn(SUBJECTS, r);
/** Only single districts' own staff records fill this list. */
export const isLocal = (s: StateData, f: Filters) => !!s.local?.includes(f.role === "teacher" && f.grades ? "teacher." : f.role);
/** Medians or averages, for whichever list is showing. */
export const paidKind = (s: StateData, f: Filters, detail: Detail | null) => (isLocal(s, f) ? "median" : detail && s.detail?.[f.role]) || s.kind;
/** Year, link and note behind a paid figure. */
export function paidSource(s: StateData, d: District | undefined, f: Filters) {
  if (isLocal(s, f)) return d?.l ?? { y: "", url: "", note: "Only the districts whose staff records we have." };
  const from = s.from?.[f.role];
  if (from) return from;
  if (s.own?.only.includes(f.role)) return { y: s.own.y, url: s.own.url, note: s.own.note };
  return { y: d?.ay ?? "", url: d?.au ?? s.paidUrl, note: d?.an ?? s.paidNote };
}
/** The state's own figure for all teachers in a district, where staff records answer first. */
export function ownFigure(s: StateData, d: District, f: Filters) {
  const role = staffRole(f.role), rec = role && !detailCode(f) && !f.degree && !isLocal(s, f) && d.l?.a?.[role]?.a?.All;
  if (rec) return `Median in its staff records: ${usd(rec[0])} in ${yearText(d.l!.y)}`;
  if (!s.own || !d.o?.teacher || f.role !== "teacher" || f.grades || f.degree) return null;
  return `State-published ${s.own.kind}: ${usd(d.o.teacher)} in ${yearText(s.own.y)}`;
}
/** Which detail file answers these filters, if the plain figures don't. */
export function detailCode(f: Filters): Role | null {
  if (isTeacher(f.role)) return f.role !== "teacher" || f.grades ? f.role : null;
  return BASIC.includes(f.role) ? null : f.role;
}
const BASIC: Role[] = ["teacher", "counselor", "librarian", "nurse"];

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
/** The bands most states report paid figures in. */
export const BANDS: Band[] = ["0", "1-5", "6-10", "11-20", "21-30", "31+"];
export const bandsOf = (s?: StateData | null) => s?.bands ?? BANDS;
const lastYear = (b: Band) => (b.endsWith("+") ? Infinity : Number(b.split("-").pop()));
export const bandOf = (y: number, bands = BANDS): Band => (y < 0 ? "All" : bands.find((b) => y <= lastYear(b)) ?? bands[bands.length - 1]);
/** A year inside the band, for the button that picks it. */
export const yearIn = (b: Band) => ({ "1-5": 3, "11-20": 15, "21-30": 25, "21+": 25 } as Partial<Record<Band, number>>)[b] ?? Math.min(lastYear(b), TOP);
export const bandText = (b: Band) => (b === "0" ? "New" : b.replace("-", "–"));
export const bandWords = (b: Band) => (b === "All" ? "All years" : b === "0" ? "New" : b === "early" ? "Early career" : b === "late" ? "Experienced" : `${bandText(b)} years`);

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

/** Every subject sits on the teacher schedule. Null when no schedule we hold covers the role. */
export const staffRole = (r: Role): StaffRole | null => (isTeacher(r) ? "teacher" : BASIC.includes(r) ? (r as StaffRole) : null);

/** Paid figures for exactly this role and these grades. All-teacher pay never stands in for one role. */
/** local: this list is only districts' own staff records, so those may fill it. Elsewhere they'd mix medians into averages. */
export function paidOf(d: District, f: Filters, detail: Detail | null, local = false): { r: PaidRole } | null {
  if (detail) {
    const r = detail[d.i]?.[isTeacher(f.role) ? f.grades : ""];
    return r ? { r } : null;
  }
  if (detailCode(f)) return null;
  const role = staffRole(f.role), r = role && (d.a?.[role] ?? (local ? d.l?.a?.[role] : undefined));
  return r ? { r } : null;
}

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
  const same: Partial<Record<Degree, PaidDegree>> = { ...(r.b30 ? {} : { b30: "b" }), ...(r.m30 ? {} : { m30: "m" }) };
  const cells = r[same[degree] ?? (degree as PaidDegree)];
  return cells && { cells, exact: !same[degree] };
}
export function paidFigure(d: District, f: Filters, exp: number, detail: Detail | null = null, bands = BANDS, local = false): Figure | null {
  const paid = paidOf(d, f, detail, local);
  const got = paid && paidCells(paid.r, f.degree);
  const cell: PaidCell | undefined = got?.cells[bandOf(exp, bands)];
  if (!got || !cell) return null;
  let [lo, hi]: (number | null)[] = [cell[2] ?? null, cell[3] ?? null];
  // Averages have no spread of their own, so their bar runs across the bands instead.
  if (lo == null && !bands.some((b) => got.cells[b]?.[2] != null) && got.cells.All?.[2] == null) {
    const all = bands.flatMap((b) => got.cells[b]?.[0] ?? []);
    if (all.length > 1) [lo, hi] = [Math.min(...all), Math.max(...all)];
  }
  return { pay: cell[0], guess: !got.exact, lo, hi, year: d.ay ?? "", staff: cell[1] };
}
export const hasDegrees = (r?: PaidRole) => !!r && !!(r.b || r.b30 || r.m || r.m30 || r.s || r.d);

/** What one state can answer for a role, so the filters only offer what exists. */
export type Offers = {
  posted: number; // districts with a schedule
  paid: number; // districts with paid figures
  steps: boolean[]; // which years-taught buttons a posted list can fill
  bands: boolean[]; // the same for paid figures
  all: boolean; // paid figures for every year together
  degrees: boolean;
};
export function offers(s: StateData, f: Filters, detail: Detail | null = null): Offers {
  const r = staffRole(f.role);
  let posted = 0, paid = 0, degrees = false;
  const steps = STEPS.map(() => 0), named = bandsOf(s), bands = named.map(() => 0);
  let all = 0;
  const schedules = r ? s.districts.flatMap((d) => d.p?.[r] ?? []) : [];
  if (r && !schedules.length && s.statewide?.[r]) schedules.push(s.statewide[r]);
  for (const p of schedules) {
    posted++;
    p.b.forEach((v, i) => { if (v != null) steps[i]++; });
  }
  for (const d of s.districts) {
    const a = paidOf(d, f, detail, isLocal(s, f))?.r;
    if (!a) continue;
    paid++;
    const cells = paidCells(a, f.degree)?.cells; // some states split by years or by education, never both
    named.forEach((b, i) => { if (cells?.[b]) bands[i]++; });
    if (cells?.All) all++;
    degrees ||= hasDegrees(a);
  }
  // A step only a handful of districts report would hide everyone else.
  return { posted, paid, degrees, steps: steps.map((n) => n * 10 > posted), bands: bands.map((n) => n > 0), all: all * 10 > paid };
}

/** The chosen years if this list has them, else the closest it does have. */
export function nearest(exp: number, years: number[], has: boolean[]): number {
  const from = Math.max(exp, 0);
  const open = years.filter((_, i) => has[i]);
  return open.sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b)[0] ?? -1;
}

/** Posted schedules answer first unless paid figures cover far more districts. */
export function pickKind(f: Filters, o: Offers, exact = false): "posted" | "paid" {
  // A schedule covers every subject alike, so it answers for one only when asked.
  if (detailCode(f) && !exact) return f.kind === "posted" && o.posted ? "posted" : "paid";
  if (f.kind && o[f.kind]) return f.kind;
  if (!o.paid) return "posted";
  if (exact) return "paid"; // asked for a subject or grades this state does split out
  return o.posted * 2 >= o.paid ? "posted" : "paid";
}

export const NEAR_MILES = 30;
export function miles(ax: number, ay: number, bx: number, by: number) {
  const r = Math.PI / 180;
  const h = Math.sin(((by - ay) * r) / 2) ** 2 + Math.cos(ay * r) * Math.cos(by * r) * Math.sin(((bx - ax) * r) / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(h));
}

/** "Dallas, TX" sits where its districts' offices are, weighted by schools. */
export function cityCenter(districts: { t?: string; x?: number | null; y?: number | null; z?: number }[], city: string, towns: [string, number, number][] = []): [number, number] | null {
  let w = 0, x = 0, y = 0;
  for (const d of districts) {
    if (d.x == null || d.y == null || d.t?.toLowerCase() !== city.toLowerCase()) continue;
    const k = (d.z ?? 0) + 1;
    w += k; x += d.x * k; y += d.y * k;
  }
  if (w) return [x / w, y / w];
  const town = towns.find(([t]) => t.toLowerCase() === city.toLowerCase());
  return town ? [town[1], town[2]] : null;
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

/** With no years picked, schedules open at ten years, and paid figures for one job or grade cover all years, as they do nationally. */
function yearsFor(f: Filters, kind: "posted" | "paid") {
  if (f.exp >= 0) return f.exp;
  return kind === "posted" || (f.exp === ANY_YEARS && f.role === "teacher" && !f.grades) ? 10 : -1;
}

export function view(s: StateData, f: Filters, detail: Detail | null = null): View {
  const o = offers(s, f, detail);
  const kind = pickKind(f, o, !!detail);
  const role = staffRole(f.role), bands = bandsOf(s), want = yearsFor(f, kind), years = want < 0 ? 10 : want;
  const exp = kind === "posted" ? nearest(want, STEPS, o.steps)
    : want < 0 && o.all ? -1 : o.bands[bands.indexOf(bandOf(years, bands))] ? years : nearest(years, bands.map(yearIn), o.bands);
  let place = s.districts;
  if (f.district) place = place.filter((d) => d.i === f.district);
  else if (f.near) {
    const c = cityCenter(place, f.near, s.towns);
    if (c) place = place.filter((d) => d.x != null && d.y != null && miles(c[0], c[1], d.x, d.y) <= NEAR_MILES);
  } else if (f.county) place = place.filter((d) => d.c === f.county);
  const found = place.flatMap((d) => {
    const fig = kind === "posted" ? postedFigure(role ? d.p?.[role] : undefined, exp, f.degree) : paidFigure(d, f, exp, detail, bands, isLocal(s, f));
    if (fig && kind === "paid" && s.est && !isLocal(s, f)) fig.guess = true;
    if (fig && kind === "paid") fig.year = paidSource(s, d, f).y;
    return fig && fig.pay >= f.min ? [{ d, f: fig }] : [];
  });
  found.sort((a, b) => b.f.pay - a.f.pay || a.d.n.localeCompare(b.d.n));
  const thirds = thirdOf(found.map((h) => h.f.pay));
  return { kind, exp, place, offers: o, hits: found.map((h) => ({ ...h, third: thirds(h.f.pay) })) };
}

/** The places with this role's pay, highest first. Figures that include extra pay come last, as they can't be ranked with the rest. */
export function rolePlaces(p: RolePlaces, f: Filters): { place: RolePlace; cell: PaidCell }[] {
  const by = p.pay[f.role] ?? {};
  const key = [f.grades && isTeacher(f.role) && `g:${f.grades}`, f.degree && `d:${f.degree}`].filter(Boolean).join(" ");
  const rows = p.places.flatMap((place) => { const cell = by[key]?.[place.id]; return cell && cell[0] >= f.min ? [{ place, cell }] : []; });
  rows.sort((a, b) => (a.place.x ?? 0) - (b.place.x ?? 0) || b.cell[0] - a.cell[0]);
  return rows;
}

export const THIRDS = [RAMP[0], RAMP[2], RAMP[4]];

export function yearRange(years: string[]) {
  const u = [...new Set(years.filter(Boolean))].sort();
  return u.length < 2 ? yearText(u[0] ?? "") : `${yearText(u[0])} to ${yearText(u[u.length - 1])}`;
}

/** Figures a state or a survey gives for this role, A to Z. They aren't ranked: each counts pay its own way. */
export function statedPlaces(p: RolePlaces, f: Filters, names: (a: string) => string): { a: string; p: StatePay }[] {
  if (f.degree || f.grades) return [];
  return Object.entries(p.stated[f.role] ?? {}).filter(([, s]) => s.v >= f.min).map(([a, s]) => ({ a, p: s })).sort((a, b) => names(a.a).localeCompare(names(b.a)));
}
