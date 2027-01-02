import { DEFAULTS, isTeacher, STEPS, TOP } from "./pay";
import { findDistrict } from "./reading";
import type { FilterKey, Filters, Grades, PlaceIndex, Role, SchoolRow } from "./types";

/**
 * Turns a sentence into filters by matching words. It answers when the language
 * model (lib/reading.ts) can't. Both only ever set filters, they never state pay.
 */
export type Answer = { filters: Filters; said: FilterKey[]; unused?: string[] };

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30 };
const REGIONS: [RegExp, string, string][] = [
  [/\b(dfw|dallas[- –]fort worth|north texas)\b/i, "TX", "Dallas"],
  [/\bbay area\b/i, "CA", "Oakland"],
  [/\bphilly\b/i, "PA", "Philadelphia"],
  [/\bpuget sound\b/i, "WA", "Seattle"],
  [/\bnyc\b(?! (public )?schools)|\bnew york city\b(?! (public )?schools)/i, "NY", "New York"],
  [/\b(las )?vegas\b/i, "NV", "Las Vegas"],
  [/\bnola\b/i, "LA", "New Orleans"],
  [/\btwin cities\b/i, "MN", "Minneapolis"],
];
/** First match wins, so the longer names come before the words inside them. */
const ROLE_WORDS: [RegExp, Role][] = [
  [/\bprincipals?,? (and|&|or) (assistant|vice|deputy)[- ]principals?\b|\b(assistant|vice|deputy)[- ]principals? (and|&|or) principals?\b/i, "prinap"],
  [/\b(assistant|vice|deputy)[- ]principals?\b/i, "asstprincipal"],
  [/\bAPs? (salary|salaries|pay)\b/, "asstprincipal"],
  [/\bprincipals?\b/i, "principal"],
  [/\badministrators?\b/i, "admin"],
  [/student support staff|support services staff/i, "support"],
  [/psychologists?\b|\bschool psych\b/i, "psychologist"],
  [/\bspeech\b|\bSLPs?\b/i, "speech"],
  [/social workers?\b/i, "socialworker"],
  [/[Oo]ccupational therapists?\b|\bOTs?\b/, "ot"],
  [/physical therapists?\b/i, "pt"],
  [/\b(instructional|literacy|math(ematics)?|academic|curriculum|teacher) coach(es)?\b/i, "coach"],
  [/reading (specialist|coach|teacher)s?\b/i, "reading"],
  [/counsell?ors?\b/i, "counselor"],
  [/librarians?\b|media specialist/i, "librarian"],
  [/\bnurses?\b/i, "nurse"],
  [/special[ -]ed(ucation)?|\bsped\b|resource (room|teacher)|inclusion teacher|teachers? (of|for) the (deaf|blind|visually|hard of hearing)/i, "sped"],
  [/bilingual|dual[- ]language|\bES[LO]L?\b|\bELL\b/i, "biling"],
  [/elementary (classroom|homeroom) teachers?\b/i, "elemclass"],
  [/computer (science|programming)/i, "cte"],
  [/\bmath(s|ematics)?\b|algebra|calculus|geometry/i, "math"],
  [/social studies|\b(history|civics)\b/i, "social"],
  [/\b(science|biology|chemistry|physics)\b/i, "science"],
  [/\b(world|foreign) languages?\b|\b(spanish|french|german|latin|mandarin) teachers?\b/i, "languages"],
  [/\bEnglish\b|language arts|\bELA\b/i, "english"],
  [/\b(art|arts|music|band|choir|theater|drama)\b/i, "arts"],
  [/\bP\.?E\.?\b|\b[Pp]hysical education\b|\bgym\b|\b[Hh]ealth teachers?\b/, "pe"],
  [/\bCTE\b|career (and |& )?tech|vocational|shop teacher/i, "cte"],
];
const GRADE_WORDS: [RegExp, Grades][] = [
  [/\b(pre-?k|preschool|kindergarten|kinder)\b/i, "prek"],
  [/\b(elementary|primary|grade)[- ]school\b|\belementary\b/i, "elem"],
  [/\b(middle|junior)[- ](school|high|grades)\b/i, "middle"],
  [/\bhigh[- ]school\b/i, "high"],
  [/\bsecondary\b/i, "secondary"],
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (q: string, words: string) => new RegExp(`(^|[^a-z0-9])${esc(words)}($|[^a-z0-9])`, "i").test(q);
export const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const SUFFIX = /\s+(isd|cisd|usd|sd|csd|city sd|area sd|public schools|school district|schools|unified|city unified)$/;

export function stepFor(years: number) {
  if (years > 32) return TOP;
  return STEPS.filter((s) => s !== TOP && s <= years).pop() ?? 0;
}

export async function ask(
  q: string,
  states: { n: string; a: string }[],
  index: PlaceIndex,
  schoolsOf: (state: string) => Promise<SchoolRow[]>,
): Promise<Answer> {
  const f: Filters = { ...DEFAULTS };
  const said = new Set<FilterKey>();
  const set = <K extends FilterKey>(k: K, v: Filters[K]) => { f[k] = v; said.add(k); };

  // Role, grades, degree, years, amount.
  const role = ROLE_WORDS.find(([r]) => r.test(q));
  if (role) set("role", role[1]);
  if (isTeacher(f.role)) {
    const g = GRADE_WORDS.find(([r]) => r.test(q));
    const n = q.match(/\b(\d{1,2})(?:st|nd|rd|th)[- ]grade/i);
    if (g) set("grades", g[1]);
    else if (n) set("grades", +n[1] < 6 ? "elem" : +n[1] < 9 ? "middle" : "high");
  }

  const plus = /(\+|plus|and)\s*\d{2}\b(?!\s*(years?|yrs?|k\b|,))/i.test(q);
  if (/\b(doctorate|doctoral|ph\.?\s?d|ed\.?\s?d)\b/i.test(q)) set("degree", "d");
  else if (/\b(specialist degree|ed\.?\s?s\b)/i.test(q)) set("degree", "s");
  else if (/\bmaster'?s?\b|\bMA\s*\+|\bM\.?Ed\b/i.test(q)) set("degree", plus ? "m30" : "m");
  else if (/\bbachelor'?s?\b|\bBA\s*\+/i.test(q)) set("degree", plus ? "b30" : "b");

  const nth = q.match(/\b(\d{1,2})(?:st|nd|rd|th)[- ]year\b/i);
  const y = q.match(new RegExp(`\\b(\\d{1,2}|${Object.keys(NUMBERS).join("|")})\\+?[- ]?(years?|yrs?)\\b`, "i"));
  if (nth && +nth[1] > 1) set("exp", stepFor(+nth[1]));
  else if (y && !/four[- ]year degree/i.test(q)) set("exp", stepFor(NUMBERS[y[1].toLowerCase()] ?? Number(y[1])));
  else if (/first[- ]year|new teachers?|new (counselors?|librarians?|nurses?|principals?|\w+ teachers?)|just starting|starting|just graduated|no experience/i.test(q)) set("exp", 0);
  else if (/\ba decade/i.test(q)) set("exp", 10);
  else if (/veteran|top step|top of (the )?(scale|schedule)|most experienced|\bmax(imum)?\b/i.test(q)) set("exp", TOP);

  const p = q.match(/(?:over|above|at least|more than|north of|\bmin(?:imum)?)\s*\$?\s*(\d{2,3})\s*(k\b|,?000\b|thousand\b)/i) ?? q.match(/\$?\b(\d{2,3})(k|,000)\s*(?:\+|or more|and up|or up)/i);
  if (p) set("min", Number(p[1]) * 1000);

  if (/actual(ly)?\b|really (make|earn|paid)|take home|real (pay|earnings)/i.test(q)) set("kind", "paid");
  else if (/\bschedule|salary scale|pay scale/i.test(q)) set("kind", "posted");

  // Place.
  const national = /(every|all|any|across|which|what) (the )?(states?|country)\b|nationwide/i.test(q);
  const dc = /\bwashington,? d\.?c\b/i.test(q) && states.find((s) => s.a === "DC");
  const named = (dc || undefined) ?? [...states].sort((a, b) => b.n.length - a.n.length).find((s) => has(q, s.n))
    ?? states.find((s) => new RegExp(`(,\\s*|\\bin )${s.a}\\b(?!\\s*\\+)`).test(q));
  if (national) set("loc", "us");
  else {
    const region = REGIONS.find(([r]) => r.test(q));
    if (region) { set("loc", region[1]); set("near", region[2]); }
    else await place(q, named, index, schoolsOf, set);
    if (!said.has("loc") && named) set("loc", named.a);
  }
  if (f.loc === "us" && f.exp === 0 && said.has("exp")) { set("metric", "st"); }
  return { filters: f, said: [...said] };
}

/** A city this size counts even without "in" or "near" before it. */
const BIG = 40;
const EVERYDAY = /^(orange|mobile|reading|independence|enterprise|commerce|surprise|paradise|providence|union|liberty)$/i;

async function place(
  q: string,
  named: { n: string; a: string } | undefined,
  index: PlaceIndex,
  schoolsOf: (state: string) => Promise<SchoolRow[]>,
  set: <K extends FilterKey>(k: K, v: Filters[K]) => void,
) {
  const text = ` ${flat(q)} `;
  // "Denver Public Schools", "Boise school district": the words before it name the district.
  const said = text.match(/ ((?:[a-z0-9]+ ){1,4}?)(?:public schools|school district|city schools|county schools) /);
  if (said) {
    const words = said[1].trim().split(" ");
    for (let i = 0; i < words.length; i++) {
      const hit = findDistrict(words.slice(i).join(" ") + (/county schools/.test(said[0]) ? " county" : ""), named?.a ?? "", { index }, true);
      if (hit) { set("loc", hit.loc!); set("district", hit.district!); return; }
    }
  }
  const rows = named ? index.districts.filter((r) => r[1] === named.a) : index.districts;

  // "Plano ISD", "Fresno Unified": the whole district name is there.
  const district = rows
    .filter((r) => { const n = flat(r[0]); return SUFFIX.test(n) && text.includes(` ${n} `); })
    .sort((a, b) => b[0].length - a[0].length || b[6] - a[6])[0];
  if (district) { set("loc", district[1]); set("district", district[2]); return; }

  // Cities with a district office. Without "near" or "in" the name must open a school's name.
  const cities = new Map<string, { city: string; state: string; schools: number }>();
  for (const [, state, , city, , , schools] of rows) {
    const c = flat(city);
    if (!c || !text.includes(` ${c} `)) continue;
    const k = `${state}|${c}`;
    const was = cities.get(k);
    cities.set(k, { city, state, schools: (was?.schools ?? 0) + schools });
  }
  for (const [city, state, schools] of index.towns) {
    const c = flat(city);
    if ((named && state !== named.a) || !text.includes(` ${c} `)) continue;
    cities.set(`${state}|${c}`, { city, state, schools });
  }
  const best = [...cities.values()].sort((a, b) => b.city.length - a.city.length || b.schools - a.schools);
  const placed = (c: string) => new RegExp(` (near|around|in|at|by|outside|from) (the )?${esc(flat(c))} `).test(text)
    || new RegExp(`,\\s*${esc(c)}\\b`, "i").test(q);

  const county = index.counties
    .filter(([c, a]) => (!named || a === named.a) && text.includes(` ${flat(c)} `))
    .sort((a, b) => b[0].length - a[0].length || b[2] - a[2])[0];
  if (county) { set("loc", county[1]); set("county", county[0]); return; }

  for (const c of best.slice(0, 3)) {
    const at = text.indexOf(` ${flat(c.city)} `) + 1;
    const words = text.slice(at).trim().split(" ");
    const cityWords = flat(c.city).split(" ").length;
    if (words.length <= cityWords) continue;
    const schools = await schoolsOf(c.state);
    for (let n = Math.min(words.length, cityWords + 4); n > cityWords; n--) {
      const phrase = words.slice(0, n).join(" ");
      const s = schools.filter(([name]) => (flat(name) + " ").startsWith(phrase + " "));
      if (!s.length) continue;
      const pick = s.find(([name]) => /high/i.test(name)) ?? s[0];
      set("loc", c.state); set("school", pick[0]); set("district", pick[1]);
      set("grades", "");                       // "High School" was part of its name
      return;
    }
  }

  const city = best.find((c) => placed(c.city)) ?? (named ? best[0] : best.find((c) => c.schools >= BIG && !EVERYDAY.test(c.city)));
  if (city && !(named && flat(city.city) === flat(named.n))) { set("loc", city.state); set("near", city.city); }
}
