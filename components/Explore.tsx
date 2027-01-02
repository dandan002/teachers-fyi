"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import stateRows from "@/public/data/states.json";
import { flat } from "@/lib/ask";
import { loadCounties, loadDetail, loadIndex, loadPlaces, loadSchools, loadState, type Counties } from "@/lib/load";
import { bandOf, bandsOf, bandText, bandWords, DEFAULTS, DEGREES, detailCode, GRADES, isTeacher, ownFigure, paidKind, paidSource, postedFigure, RAMP, rolePlaces, statedPlaces, ROLE_GROUPS, ROLES, staffRole, STEPS, stepText, stepWords, THIRDS, usd, view as build, yearIn, yearRange, yearText } from "@/lib/pay";
import type { Detail, FilterKey, Filters, Grades, PlaceIndex, Role, RolePlaces, SchoolRow, StateData, StatePay, StateRow } from "@/lib/types";
import { search } from "@/lib/search";
import { fromQuery, toQuery } from "@/lib/url";
import District from "./District";
import { DistrictCard, PlaceCard, type Brief } from "./Card";
import Finder, { type Choice } from "./Finder";
import { Chevron, SearchIcon } from "./Icons";
import Results, { type Row } from "./Results";
import StateMap from "./StateMap";
import UsMap from "./UsMap";

const ALL = stateRows as StateRow[];
const CODES = ALL.map((s) => s.a);
const nameOf = (a: string) => ALL.find((s) => s.a === a)?.n ?? a;
const EXAMPLES = ["Special ed near Pittsburgh, ten years in", "Which states pay new teachers best?", "What does Plano East pay with a master's?"];
const AMOUNTS = [45, 50, 55, 60, 65, 70, 75, 80, 90, 100].map((n) => n * 1000);
const NOWHERE = { near: "", county: "", district: "", school: "" };

export default function Explore() {
  const [f, setF] = useState<Filters>(DEFAULTS);
  const [q, setQ] = useState("");
  const [said, setSaid] = useState<FilterKey[]>([]);
  const [unused, setUnused] = useState<string[]>([]);
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState<"" | "busy" | "miss" | "failed">("");
  const [data, setData] = useState<{ s: StateData; c: Counties } | null>(null);
  const [roles, setRoles] = useState<RolePlaces | null>(null);
  const [detail, setDetail] = useState<{ key: string; rows: Detail } | null>(null);
  const [broken, setBroken] = useState(false);
  const [index, setIndex] = useState<PlaceIndex | null>(null);
  const [schools, setSchools] = useState<{ a: string; rows: SchoolRow[] } | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const run = useRef(0);

  // ---- address bar ----
  useEffect(() => {
    const read = () => {
      const r = fromQuery(location.search, CODES);
      setF(r.f); setQ(r.q); setSelected(r.f.district); setSaid([]); setUnused([]);
    };
    read();
    addEventListener("popstate", read);
    return () => removeEventListener("popstate", read);
  }, []);
  const go = useCallback((next: Filters, text: string) => {
    const url = location.pathname + toQuery(next, text);
    const was = fromQuery(location.search, CODES).f;
    const moved = was.loc !== next.loc || was.open !== next.open;
    try { history[moved ? "pushState" : "replaceState"](null, "", url); } catch { /* some embeds lock the address bar */ }
    setF(next);
  }, []);
  /** A filter changed by hand: the sentence no longer describes it. */
  const change = useCallback((patch: Partial<Filters>) => {
    go({ ...f, open: "", ...patch }, "");
    setSaid((s) => s.filter((k) => !(k in patch)));
    setUnused([]); setStatus("");
  }, [f, go]);

  // ---- data ----
  const loadPlace = useCallback((a: string) => {
    let live = true;
    setBroken(false);
    Promise.all([loadState(a), loadCounties(a)]).then(([s, c]) => live && setData({ s, c }), () => live && setBroken(true));
    return () => { live = false; };
  }, []);
  useEffect(() => (f.loc === "us" ? undefined : loadPlace(f.loc)), [f.loc, loadPlace]);
  const wantIndex = useCallback(() => { loadIndex().then(setIndex, () => {}); }, []);
  const wantSchools = useCallback(() => { if (f.loc !== "us") loadSchools(f.loc).then((rows) => setSchools({ a: f.loc, rows }), () => {}); }, [f.loc]);

  const submit = async (text: string) => {
    const mine = ++run.current;
    setQ(text); setStatus("busy");
    try {
      const a = await search(text, ALL);
      if (mine !== run.current) return;
      if (!a.said.length) { setSaid([]); setUnused([]); setStatus("miss"); return; }
      go(a.filters, text); setSaid(a.said); setUnused(a.unused ?? []); setSelected(a.filters.district); setStatus("");
    } catch { if (mine === run.current) setStatus("failed"); }
  };

  // ---- places ----
  const pickPlace = useCallback((key: string) => {
    const [kind, a = "us", rest = ""] = key.split("|");
    const to: Partial<Filters> = { ...NOWHERE, loc: a };
    if (kind === "near") to.near = rest;
    if (kind === "county") to.county = rest;
    if (kind === "district") to.district = rest;
    change(to); setSelected(kind === "district" ? rest : "");
  }, [change]);
  const findPlace = useCallback((text: string): Choice[] => {
    const t = flat(text);
    const states = ALL.filter((s) => !t || flat(s.n).startsWith(t) || s.a.toLowerCase() === t).map((s) => ({ key: `state|${s.a}`, label: s.n }));
    if (!t) return [{ key: "state|us", label: "All states" }, ...states];
    if (!index) return states;
    const cities = new Map<string, { a: string; city: string; z: number }>();
    for (const [, a, , city, , , z] of index.districts) {
      if (!flat(city).startsWith(t)) continue;
      const k = a + flat(city);
      cities.set(k, { a, city, z: (cities.get(k)?.z ?? 0) + z });
    }
    for (const [city, a, z] of index.towns) if (flat(city).startsWith(t)) cities.set(a + flat(city), { a, city, z });
    const near = [...cities.values()].sort((x, y) => y.z - x.z).slice(0, 8).map((c) => ({ key: `near|${c.a}|${c.city}`, label: `Near ${c.city}, ${c.a}` }));
    const counties = index.counties.filter(([c]) => flat(c).startsWith(t)).sort((x, y) => y[2] - x[2]).slice(0, 6).map(([c, a]) => ({ key: `county|${a}|${c}`, label: `${c}, ${a}` }));
    const districts = index.districts.filter((r) => (" " + flat(r[0])).includes(" " + t))
      .sort((x, y) => Number(flat(y[0]).startsWith(t)) - Number(flat(x[0]).startsWith(t)) || y[6] - x[6]).slice(0, 25)
      .map((r) => ({ key: `district|${r[1]}|${r[2]}`, label: r[0], sub: [r[3], r[1]].filter(Boolean).join(", ") }));
    return [...states, ...near, ...counties, ...districts];
  }, [index]);

  const state = data && data.s.a === f.loc ? data.s : null;
  const findSchool = useCallback((text: string): Choice[] => {
    const rows = schools?.a === f.loc ? schools.rows : [];
    const t = flat(text), names = new Map(state?.districts.map((d) => [d.i, d.n]));
    const hits = rows.map((r, i) => [r, i] as const).filter(([r]) => (!f.district || f.school || r[1] === f.district) && (" " + flat(r[0])).includes(" " + t));
    return [...(f.school && !t ? [{ key: "", label: "Any school" }] : []), ...hits.slice(0, 60).map(([r, i]) => ({ key: String(i), label: r[0], sub: names.get(r[1]) }))];
  }, [schools, state, f.loc, f.district, f.school]);
  const pickSchool = (key: string) => {
    const row = key ? schools?.rows[Number(key)] : undefined;
    change(row ? { ...NOWHERE, school: row[0], district: row[1] } : { school: "", district: "" });
    setSelected(row?.[1] ?? "");
  };

  // ---- what to show ----
  const us = f.loc === "us";
  const code = detailCode(f);
  const need = state && code && state.detail?.[code] ? `${state.a}-${code}` : "";
  const loadMore = useCallback(() => {
    if (!need) return;
    let live = true;
    setBroken(false);
    const [a, c] = need.split("-");
    loadDetail(a, c).then((rows) => live && setDetail({ key: need, rows }), () => live && setBroken(true));
    return () => { live = false; };
  }, [need]);
  useEffect(loadMore, [loadMore]);
  const extra = need && detail?.key === need ? detail.rows : null;
  const v = useMemo(() => (state && (!need || extra) ? build(state, f, extra) : null), [state, f, need, extra]);
  const teacherOnly = isTeacher(f.role);
  // One role across the country: only places whose staff records say who does that job.
  const byRole = us && (f.role !== "teacher" || !!f.grades);
  const wantRoles = us && !roles;
  const loadRoles = useCallback(() => { setBroken(false); loadPlaces().then(setRoles, () => setBroken(true)); }, []);
  useEffect(() => { if (wantRoles) loadRoles(); }, [wantRoles, loadRoles]);
  const found = useMemo(() => (byRole && roles ? rolePlaces(roles, f) : null), [byRole, roles, f]);
  const others = useMemo(() => (byRole && roles ? statedPlaces(roles, f, nameOf) : []), [byRole, roles, f]);
  const stated = useMemo(() => Object.fromEntries(others.map(({ a, p }) => [a, p])), [others]);
  const rest = useMemo<Row[]>(() => others.map(({ a, p }) => ({
    id: a, name: nameOf(a), pay: p.v, guess: !!p.g, lo: null, hi: null, sub: [p.w, yearRange(p.y), p.m && "median", p.x && "includes extra pay"].filter(Boolean).join(" · "),
  })), [others]);
  const figures = useMemo(() => (byRole ? Object.fromEntries((found ?? []).map(({ place, cell }) => [place.id, { id: place.id, name: place.n, pay: cell[0] }])) : undefined), [byRole, found]);
  const rows = useMemo<Row[]>(() => {
    if (byRole) return (found ?? []).map(({ place, cell }) => ({
      id: place.id, name: place.n, pay: cell[0], guess: false, lo: cell[2] ?? null, hi: cell[3] ?? null,
      sub: [cell[1] != null && `${cell[1].toLocaleString("en-US")} staff`, yearText(place.y), place.x && "includes extra pay"].filter(Boolean).join(" · "),
    }));
    if (us) {
      const have = (s: StateRow) => {
        const p = f.metric === "avg" && roles?.places.find((x) => x.a === s.a && !x.d), cell = p && roles?.pay.teacher?.[""]?.[p.id];
        return cell ? `Median ${usd(cell[0])}` : undefined;
      };
      // Total pay can't be ranked with base pay, so it goes last.
      return ALL.flatMap((s) => { const p = s[f.metric]; return p && p.v >= f.min ? [{ s, p }] : []; }).sort((a, b) => (a.p.x ?? 0) - (b.p.x ?? 0) || b.p.v - a.p.v)
        .map(({ s, p }) => ({
          id: s.a, name: s.n, also: have(s), pay: p.v, guess: !!p.g, lo: null, hi: null,
          sub: [p.w ?? `${p.n.toLocaleString("en-US")} ${p.n === 1 ? p.by.slice(0, -1) : p.by}`, yearRange(p.y), p.x && "includes extra pay"].filter(Boolean).join(" · "),
        }));
    }
    if (!v) return [];
    const mixed = new Set(v.hits.map((h) => h.f.year)).size > 1;
    return v.hits.map(({ d, f: g }) => ({
      id: d.i, name: d.n, pay: g.pay, guess: g.guess, lo: g.lo, hi: g.hi,
      sub: [d.c, g.staff != null && `${g.staff.toLocaleString("en-US")} staff`, mixed && yearText(g.year)].filter(Boolean).join(" · "),
      also: (v.kind === "paid" && ownFigure(state!, d, f)) || undefined,
    }));
  }, [us, byRole, found, roles, state, f, v]);

  const pickState = useCallback((a: string) => {
    if (ALL.find((s) => s.a === a)?.total || a === "NC") pickPlace(`state|${a}`); else setSelected((s) => (s === a ? "" : a));
  }, [pickPlace]);
  /** The sentence and its rings still hold when a district opens or closes. */
  const open = useCallback((id: string) => { if (id) setSelected(id); go({ ...f, open: id }, q); }, [f, q, go]);
  // Stacked layouts put the map card out of sight of the list, so a row opens the page itself.
  const pickRow = useCallback((id: string) => {
    const one = byRole && roles?.places.find((p) => p.id === id);
    if (one) pickPlace(one.d ? `district|${one.a}|${one.d}` : `state|${one.a}`);
    else if (us) pickState(id); else if (matchMedia("(max-width:980px)").matches) open(id); else setSelected(id);
  }, [us, byRole, roles, pickPlace, pickState, open]);
  const page = f.open ? state?.districts.find((d) => d.i === f.open) : undefined;
  const chosen = state?.districts.find((d) => d.i === selected);
  /** What the national map says about a state or city, in its label and in full on its card. */
  const about = useCallback((id: string) => {
    const s = ALL.find((x) => x.a === id), hit = found?.find((x) => x.place.id === id), name = hit?.place.n ?? s?.n ?? id;
    if (byRole) {
      const c = hit?.cell, p = stated[id];
      if (!c && p) return { name, pay: (p.g ? "≈ " : "") + usd(p.v), sub: [p.w, yearRange(p.y), p.x && "includes extra pay"].filter(Boolean).join(" · ") };
      return { name, pay: c && usd(c[0]), sub: hit ? [c![1] != null && `${c![1].toLocaleString("en-US")} staff`, yearText(hit.place.y), hit.place.x && "includes extra pay"].filter(Boolean).join(" · ") : s && roles?.published[f.role]?.includes(s.a) ? "No statewide figure. Open it to see pay by district." : `No ${jobText(f)} pay yet` };
    }
    const p = s?.[f.metric];
    return { name, pay: p && (p.g ? "≈ " : "") + usd(p.v), sub: p ? [p.w ?? `${p.n.toLocaleString("en-US")} ${p.n === 1 ? p.by.slice(0, -1) : p.by}`, yearRange(p.y), p.x && "includes extra pay"].filter(Boolean).join(" · ") : `No ${f.metric === "avg" ? "average" : "starting pay"} yet` };
  }, [byRole, found, f, roles, stated]);
  const tip = useCallback((id: string) => { const x = about(id); return { title: x.name, pay: x.pay, sub: x.sub }; }, [about]);
  const brief = useMemo<Brief | null>(() => {
    const s = ALL.find((x) => x.a === selected), hit = found?.find((x) => x.place.id === selected);
    if (!us || (!s && !hit)) return null;
    const x = about(selected), out: Brief = { title: x.name, sub: x.sub, lines: [] };
    if (byRole) {
      if (hit) out.lines.push(`The median ${jobText(f)} is paid ${x.pay}.${hit.cell[2] ? ` The middle half are paid ${usd(hit.cell[2])} to ${usd(hit.cell[3]!)}.` : ""}`);
      const p = stated[selected];
      if (!hit && p) {
        out.lines.push(`The ${p.m ? "median" : "average"} ${jobText(f)} is paid ${p.g ? "about " : ""}${usd(p.v)}. ${p.note ?? ""}`);
        out.source = p.u;
      }
      if (hit?.place.d) out.go = { label: `Open ${x.name}`, on: () => pickPlace(`district|${hit.place.a}|${hit.place.d}`) };
    } else if (s) {
      const say = (p: NonNullable<StateRow["avg"]>) => `${p.g ? "about " : ""}${usd(p.v)}`;
      if (s.avg) out.lines.push(`Teachers average ${say(s.avg)}${f.metric === "st" ? ` (${yearRange(s.avg.y)})` : ""}.${s.avg.note ? ` ${s.avg.note}` : ""}`);
      if (s.st) out.lines.push(`New teachers start at ${say(s.st)} on average${f.metric === "avg" ? ` (${yearRange(s.st.y)} schedules)` : ""}.`);
      out.source = s.avg?.u;
    }
    if (!out.go && s && (s.total || s.a === "NC")) out.go = { label: `Open ${s.n}`, on: () => pickPlace(`state|${s.a}`) };
    return out;
  }, [selected, found, us, about, byRole, f, pickPlace, stated]);
  const cardRef = useCallback((el: HTMLDivElement | null) => setCardHeight(el ? el.offsetHeight + 24 : 0), []);

  const toggle = useCallback((id: string) => setSelected((was) => (was === id ? "" : id)), []);
  const narrowed = !!(f.near || f.county || f.district || f.school);
  const ring = (...keys: FilterKey[]) => (keys.some((k) => said.includes(k)) ? " ringed" : "");
  const place = us ? "All states" : f.district && !f.school ? (state?.districts.find((d) => d.i === f.district)?.n ?? nameOf(f.loc)) : f.near ? `Near ${f.near}, ${f.loc}` : f.county ? `${f.county}, ${f.loc}` : nameOf(f.loc);
  const wide = v?.kind === "paid" ? (state?.districts.some((d) => v.hits.length > 0 && paidKind(state, f, extra) === "median" && (d.a?.teacher?.a?.All?.length ?? 0) > 2) ? "Middle half of staff" : v.offers.bands.some(Boolean) ? "Lowest to highest band" : "") : rows.some((r) => r.hi != null) ? "Start to top" : "";
  const amounts = f.min && !AMOUNTS.includes(f.min) ? [...AMOUNTS, f.min].sort((a, b) => a - b) : AMOUNTS;
  const onSchedule = staffRole(f.role);
  const sw = v?.kind === "posted" && onSchedule ? state?.statewide?.[onSchedule] : undefined;
  const swPay = sw && v ? postedFigure(sw, v.exp, f.degree) : null;

  const count = byRole ? (found ? `${rows.length + rest.length} ${rows.length + rest.length === 1 ? "place" : "places"}` : "") : us
    ? `${rows.filter((r) => r.id !== "DC").length} ${rows.length === 1 ? "state" : "states"}${rows.some((r) => r.id === "DC") ? " and DC" : ""}`
    : v ? `${rows.length.toLocaleString("en-US")} ${rows.length === 1 ? "district" : "districts"}` : "";
  const legend = byRole ? [{ c: RAMP[2], t: rest.length ? "Staff records" : "Has figures" }, ...(rest.length ? [{ c: RAMP[0], t: "Reported or estimated" }] : []), { c: "#fff", t: rest.length ? "No statewide figure" : "None yet" }] : us
    ? (f.metric === "avg" ? ["Under $60k", "$60k", "$66k", "$74k", "$86k+"] : ["Under $43k", "$43k", "$46k", "$49k", "$54k+"]).map((t, i) => ({ c: RAMP[i], t }))
    : [{ c: THIRDS[2], t: "Top third" }, { c: THIRDS[1], t: "Middle" }, { c: THIRDS[0], t: "Lower" }];

  const here = f.district && v?.kind === "paid" ? state?.districts.find((d) => d.i === f.district) : undefined, hereOwn = here && ownFigure(state!, here, f);
  let empty = "";
  const job = jobText(f);
  /** This state has no figure for the exact job asked for. */
  const missing = !!v && v.kind === "paid" && !v.offers.paid && !!code;
  if (byRole) empty = !found || rows.length || rest.length ? "" : f.min ? "Nowhere we have pays that much. Lower the amount." : `No place we have reports ${job} pay from staff records yet.`;
  else if (missing) empty = `No ${job} pay ${state!.roles?.[f.role] ? "by district " : ""}for ${nameOf(f.loc)} yet. ${together(state!, f) || (state!.districts.some((d) => d.a) && teacherOnly ? "Its paid figures cover all teachers together." : "")}`.trim();
  else if (!rows.length && (us || v)) {
    if (us) empty = "No state averages that much. Lower the amount.";
    else if (!v!.offers.posted && !v!.offers.paid) empty = `We don't have ${ROLES[f.role].toLowerCase()} pay ${state!.roles?.[f.role] || (f.role === "teacher" && state!.avg) ? "by district " : ""}for ${nameOf(f.loc)} yet.`, empty = [empty, together(state!, f)].join(" ").trim();
    else if (f.min) empty = "Nothing here pays that much. Lower the amount or add years.";
    else if (hereOwn) empty = `${place} isn’t in the state’s list. ${hereOwn}.`;
    else if (!swPay) empty = "No figure here for these filters yet. Try fewer of them.";
  }

  if (page && state) return (
    <div className="app">
      <header><a href="/" className="mark">teachers.fyi</a></header>
      <main><District key={page.i} d={page} state={state} stateName={nameOf(f.loc)} f={f} back={place === page.n ? nameOf(f.loc) : place} onBack={() => open("")} onOpen={open} /></main>
    </div>
  );
  return (
    <div className="app">
      <header><a href="/" className="mark">teachers.fyi</a></header>
      <main>
        <h1 className="hidden">Explore teacher pay</h1>
        <form className="ask" role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); if (q.trim()) submit(q.trim()); }}>
          <SearchIcon />
          <input aria-label="Ask about teacher pay" value={q} onChange={(e) => setQ(e.target.value)} onFocus={wantIndex} placeholder={EXAMPLES[0]} enterKeyHint="search" maxLength={300} />
          <button type="submit" className="btn-ink">Search</button>
        </form>
        {(status || (!said.length && us)) && (
          <div className="help" aria-live="polite">
            {status === "busy" && <span>Searching</span>}
            {status === "miss" && <span>No filter matches that.</span>}
            {status === "failed" && <span>Search didn&rsquo;t load. Try again.</span>}
            {status !== "busy" && EXAMPLES.map((t) => <button key={t} type="button" className="eg" onClick={() => submit(t)}>{t}</button>)}
          </div>
        )}
        {!status && unused.length > 0 && <p className="unused" aria-live="polite">Not used: {unused.map((u) => `\u201c${u}\u201d`).join(", ")}</p>}
        <div className="filters">
          <Finder label="Place" value={place} ringed={said.includes("loc")} placeholder="State, city, county or district" find={findPlace} onOpen={wantIndex} onPick={pickPlace} />
          <Pick label="Role" ring={ring("role")} value={f.role} onChange={(x) => change({ role: x as Role, ...(isTeacher(x as Role) ? {} : { grades: "" }) })} groups={ROLE_GROUPS.map(([t, r]) => [t, Object.entries(r)])} />
          <Pick label="Grades" ring={ring("grades")} disabled={!teacherOnly} value={f.grades} onChange={(x) => change({ grades: x as Grades })} options={[["", "Any"], ...Object.entries(GRADES)]} />
          <Finder label="School" value={f.school || "Any"} ringed={said.includes("school")} disabled={us} placeholder="School name" find={findSchool} onOpen={wantSchools} onPick={pickSchool} />
          <Pick label="Education" ring={ring("degree")} value={f.degree} onChange={(x) => change({ degree: x as Filters["degree"] })} options={[["", "Any"], ...Object.entries(DEGREES)]} />
          <Pick label="Pays at least" ring={ring("min")} value={String(f.min)} onChange={(x) => change({ min: Number(x) })} options={[["0", "Any"], ...amounts.map((n) => [String(n), usd(n)] as [string, string])]} />
          <span className="gap" />
          {byRole ? null : us ? (
            <div className={"seg" + ring("metric")} role="group" aria-label="Which pay">
              <button type="button" aria-pressed={f.metric === "avg"} onClick={() => change({ metric: "avg" })}>Average pay</button>
              <button type="button" aria-pressed={f.metric === "st"} onClick={() => change({ metric: "st" })}>Starting pay</button>
            </div>
          ) : (
            <div className="years">
              <span>Years taught</span>
              <div className={"seg" + ring("exp")} role="group" aria-label="Years taught">
                {v?.kind === "paid" ? (
                  <>
                    <button type="button" aria-pressed={v.exp < 0} disabled={!v.offers.all} onClick={() => change({ exp: -1 })}>All</button>
                    {bandsOf(state).map((b, i) => <button key={b} type="button" aria-pressed={v.exp >= 0 && bandOf(v.exp, bandsOf(state)) === b} disabled={!v.offers.bands[i]} onClick={() => change({ exp: yearIn(b) })}>{bandText(b)}</button>)}
                  </>
                ) : STEPS.map((y, i) => <button key={y} type="button" aria-pressed={y === (v?.exp ?? (f.exp < 0 ? 10 : f.exp))} disabled={!!v && !v.offers.steps[i]} onClick={() => change({ exp: y })}>{stepText(y)}</button>)}
              </div>
            </div>
          )}
        </div>
        <div className="split">
          <section aria-label="Map" className="map" onKeyDown={(e) => { if (e.key === "Escape") setSelected(""); }}>
            {us ? <UsMap states={ALL} metric={f.metric} min={teacherOnly ? f.min : 0} figures={figures} stated={stated} tip={tip} selected={selected} cardHeight={cardHeight} onPick={toggle} />
              : state && v ? <StateMap key={f.loc} name={nameOf(f.loc)} counties={data!.c} districts={state.districts} view={v} focus={[f.near, f.county, f.district].join("|")} selected={selected} county={f.county} cardHeight={cardHeight} onPick={setSelected} onCounty={(c) => pickPlace(c ? `county|${f.loc}|${c}` : `state|${f.loc}`)} onState={(n) => { const s = ALL.find((x) => x.n === n); if (s) pickState(s.a); }} />
                : broken ? <p className="wait">{nameOf(f.loc)} didn&rsquo;t load. <button type="button" className="link" onClick={() => { loadPlace(f.loc); loadMore(); }}>Try again</button></p> : <p className="wait">Loading {nameOf(f.loc)}</p>}
            {!us && <button type="button" className="btn-line back" onClick={() => pickPlace(narrowed ? `state|${f.loc}` : "state|us")}>{narrowed ? `All of ${f.loc === "DC" ? "DC" : nameOf(f.loc)}` : "All states"}</button>}
            <div className="legend">{legend.map((g) => <span key={g.t}><i style={{ background: g.c }} />{g.t}</span>)}</div>
            {chosen && v && state && <DistrictCard ref={cardRef} d={chosen} f={f} detail={extra} view={v} state={state} onClose={() => setSelected("")} onOpen={() => open(chosen.i)} />}
            {brief && <PlaceCard key={selected} ref={cardRef} b={brief} onClose={() => setSelected("")} />}
          </section>
          <section aria-label="Results" className="results">
            <div className="results-head">
              <div><h2 aria-live="polite">{count}</h2><span className="mute">{us ? "" : v && yearRange(v.hits.map((h) => h.f.year))}</span></div>
              {v && (
                <div className={"seg" + ring("kind")} role="group" aria-label="Posted or paid">
                  <button type="button" aria-pressed={v.kind === "posted"} disabled={!v.offers.posted} onClick={() => change({ kind: "posted" })}>Posted</button>
                  <button type="button" aria-pressed={v.kind === "paid"} disabled={!v.offers.paid} onClick={() => change({ kind: "paid" })}>Paid</button>
                </div>
              )}
            </div>
            {sw && swPay && v && (
              <a className="statewide" href={sw.u} target="_blank" rel="noreferrer"><span>{sw.n}<small>{yearText(sw.y)}, {stepWords(v.exp).toLowerCase()}</small></span><b className="num">{swPay.guess ? "≈ " : ""}{usd(swPay.pay)}</b></a>
            )}
            {state?.avg && f.role === "teacher" && !f.grades && !f.school && (
              <Statewide p={state.avg} />
            )}
            {state?.roles?.[f.role] && !f.degree && !f.school && !f.district && <Statewide p={state.roles[f.role]!} />}
            {byRole && !found && <p className="empty">{broken ? <>These figures didn&rsquo;t load. <button type="button" className="link" onClick={loadRoles}>Try again</button></> : "Loading"}</p>}
            {empty ? <p className="empty">{empty}</p> : rows.length + rest.length > 0 && (
              <Results rows={rows} rest={us ? rest : undefined} selected={selected} onPick={pickRow}
                columns={byRole ? ["Place", "Median", "Middle half of staff"] : us ? ["State", f.metric === "avg" ? "Average" : "Starting",  ""] : ["District", v!.kind === "posted" ? stepWords(v!.exp) : bandWords(bandOf(v!.exp, bandsOf(state))), wide]} />
            )}
            {missing && (
              <div className="ways">
                <button type="button" className="btn-line" onClick={() => pickPlace("state|us")}>Places with {job} pay</button>
                {v!.offers.posted > 0 && <button type="button" className="btn-line" onClick={() => change({ kind: "posted" })}>Posted schedules</button>}
                {teacherOnly && <button type="button" className="btn-line" onClick={() => change({ role: "teacher", grades: "" })}>All teachers</button>}
              </div>
            )}
            {byRole ? found && <RoleFoot f={f} roles={roles!} years={found.map((r) => r.place.y)} onPick={(a) => pickPlace(`state|${a}`)} /> : <Foot f={f} state={state} v={v} us={us} detail={extra} />}
          </section>
        </div>
      </main>
    </div>
  );
}

function Pick({ label, value, options = [], groups, disabled, ring, onChange }: { label: string; value: string; options?: [string, string][]; groups?: [string, [string, string][]][]; disabled?: boolean; ring: string; onChange: (v: string) => void }) {
  const list = (o: [string, string][]) => o.map(([k, t]) => <option key={k} value={k}>{t}</option>);
  return (
    <label className={"pick" + ring + (disabled ? " off" : "")}>{label} <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {groups ? groups.map(([t, o]) => <optgroup key={t} label={t}>{list(o)}</optgroup>) : list(options)}
    </select><Chevron /></label>
  );
}

/** How the state figures are worked out, and which states have none. */
function UsFoot({ metric }: { metric: Filters["metric"] }) {
  const none = ALL.filter((s) => !s[metric]).map((s) => s.n);
  return (
    <p className="foot">
      {metric === "avg"
        ? "Averages for all teachers. We work them out from staff records or from each district’s pay, weighted by its teachers. Where a row says who reported it, that figure covers the state better than the district data we have. ≈ is a rougher estimate, such as one from a survey, medians or federal finance data. "
        : "Our own averages of the first step for a bachelor’s degree on posted schedules, weighted by schools. States appear once schedules cover half their public schools. "}
      School years differ, and so does what states count as pay. Open a state for its sources.
      {none.length > 0 && ` No ${metric === "avg" ? "average" : "starting pay"} yet for ${none.length} places: ${none.join(", ")}.`}
    </p>
  );
}

/** "special ed teacher", or "elementary math teacher" once grades are picked. */
function jobText(f: Filters) {
  const job = f.role === "biling" ? "bilingual or ESL teacher" : f.role === "pe" ? "PE or health teacher" : ROLES[f.role].toLowerCase();
  return f.grades && isTeacher(f.role) ? `${GRADES[f.grades] === GRADES.prek ? "pre-K and K" : GRADES[f.grades].toLowerCase()} ${job}` : job;
}

/** A statewide figure somebody else reports, with who and what it covers. */
function Statewide({ p }: { p: StatePay }) {
  return <a className="statewide" href={p.u} target="_blank" rel="noreferrer"><span>Statewide {p.m ? "median" : "average"}<small>{p.w}, {yearRange(p.y)}. {p.note}</small></span><b className="num">{p.g ? "≈ " : ""}{usd(p.v)}</b></a>;
}

function RoleFoot({ f, roles, years, onPick }: { f: Filters; roles: RolePlaces; years: string[]; onPick: (a: string) => void }) {
  const said = roles.stated[f.role] ?? {}, others = (roles.published[f.role] ?? []).filter((a) => !said[a]), more = statedPlaces(roles, f, nameOf);
  return (
    <p className="foot">
      {more.length ? "Ranked places are" : "Worked"}{more.length ? " worked" : ""} out from individual staff records, for all years taught. Open a place for its source.{new Set(years).size > 1 && ` School years run from ${yearRange(years)}, so some of the gap between places is timing.`}
      {more.length > 0 && " The rest are figures a state or a survey gives, and each counts pay its own way."}{more.some((x) => x.p.w?.startsWith("Census")) && " ≈ is an estimate. Where we could check Census estimates against staff records, most were close, but one for nurses was 20% low."}
      {others.length > 0 && <> In these states we have this job&rsquo;s pay for some or all districts, with no statewide figure: {others.map((a, i) => <span key={a}>{i > 0 && ", "}<button type="button" className="link" onClick={() => onPick(a)}>{nameOf(a)}</button></span>)}.</>}
    </p>
  );
}

/** Where to look when a state counts leaders as one group. */
function together(s: StateData, f: Filters) {
  if (f.role !== "principal" && f.role !== "asstprincipal") return "";
  return s.detail?.prinap ? "Most districts here report principals and assistant principals together. Pick “Principal or assistant principal” to see them."
    : s.detail?.admin ? "This state reports administrators as one group. Pick “Administrator” to see them." : "";
}

function Foot({ f, state, v, us, detail }: { detail: Detail | null; f: Filters; state: StateData | null; v: ReturnType<typeof build> | null; us: boolean }) {
  if (us) return <UsFoot metric={f.metric} />;
  if (!state || !v) return null;
  const guess = v.hits.some((h) => h.f.guess);
  const one = v.hits.length === 1 ? v.hits[0].d : undefined; // New York City has its own source
  let theirs: ReactNode = null;
  const out: string[] = [];
  if (v.kind === "posted") {
    out.push("What the schedule says, before stipends.");
    if (detailCode(f)) out.push(f.role === "sped" || f.role === "biling" ? "These teachers are on the teacher schedule, and many districts add a stipend." : "Every subject and grade is on the same teacher schedule.");
    if (guess) out.push(f.degree && f.degree !== "b" ? "≈ means the schedule has no lane for this education, so it shows the closest one below, or years counted from step order." : "≈ means years counted from step order, or the closest lane to a bachelor's.");
    if (v.offers.posted && !v.offers.steps[STEPS.indexOf(10)] && !state.postedNote) out.push("Its source lists only some years, so the rest are off.");
    if (state.postedNote) out.push(state.postedNote);
  } else {
    out.push(`${paidKind(state, f, detail) === "median" ? "Median" : "Average"} of what staff were paid.`);
    if (!v.offers.paid) return null;
    if (guess && (!state.est || f.degree)) out.push(v.offers.degrees ? "≈ leaves out extra credits, which paid figures don't split." : "≈ covers all education levels, because this state doesn't split them.");
    if (!v.offers.bands.some(Boolean)) {
      const byLevel = isTeacher(f.role) && !detail && !f.degree && state.bands && v.offers.degrees;
      out.push(detail && f.grades && f.role !== "teacher" ? "Subject and grades together aren't split by years or education."
        : byLevel ? "Pick an education to see pay by years taught."
        : f.degree && state.districts.some((d) => d.a?.teacher?.a?.["1-5"]) ? "This state doesn't split years and education together, so this covers all years."
        : "This state doesn't split these figures by years taught.");
    }
    out.push(together(state, f));
    out.push(paidSource(state, one, f).note);
    if (state.own && f.role === "teacher" && !f.grades && !f.degree) theirs = <> State-published figures are for each district&rsquo;s teachers of every experience level. <a href={state.own.url} target="_blank" rel="noreferrer">State source</a></>;
  }
  if (f.school) out.push("Schools pay on their district's schedule.");
  return <p className="foot">{out.filter(Boolean).join(" ")} {v.kind === "paid" && paidSource(state, one, f).url ? <><a href={paidSource(state, one, f).url} target="_blank" rel="noreferrer">Source</a>{theirs}</> : "Open a district for its source."}</p>;
}
