import { DEFAULTS, DEGREES, GRADES, isTeacher, ROLES, TOP } from "./pay";
import type { Degree, Filters, Grades, Role } from "./types";

/** Filters live in the address bar, so any view can be shared. */
export function toQuery(f: Filters, q = ""): string {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  for (const k of Object.keys(DEFAULTS) as (keyof Filters)[]) if (f[k] !== DEFAULTS[k]) p.set(k, String(f[k]));
  const s = p.toString();
  return s ? "?" + s : "";
}

export function fromQuery(search: string, states: string[]): { f: Filters; q: string } {
  const p = new URLSearchParams(search);
  const f: Filters = { ...DEFAULTS };
  const text = (k: string) => (p.get(k) ?? "").slice(0, 120);
  const loc = text("loc").toUpperCase();
  if (states.includes(loc)) {
    f.loc = loc;
    f.near = text("near"); f.county = text("county"); f.district = text("district"); f.school = text("school"); f.open = text("open");
  }
  const role = text("role");
  if (Object.hasOwn(ROLES, role)) f.role = role as Role;
  const grades = text("grades");
  if (Object.hasOwn(GRADES, grades) && isTeacher(f.role)) f.grades = grades as Grades;
  const degree = text("degree");
  if (Object.hasOwn(DEGREES, degree)) f.degree = degree as Degree;
  const kind = text("kind");
  if (kind === "posted" || kind === "paid") f.kind = kind;
  if (text("metric") === "st") f.metric = "st";
  const min = Number(text("min"));
  if (min > 0 && min < 1e6) f.min = Math.round(min);
  const exp = p.has("exp") ? Number(text("exp")) : DEFAULTS.exp;
  if (Number.isInteger(exp) && ((exp >= -1 && exp <= 60) || exp === TOP)) f.exp = exp;
  return { f, q: (p.get("q") ?? "").slice(0, 300) };
}
