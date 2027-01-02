"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadFull, loadSchools } from "@/lib/load";
import {
  bandsOf, bandWords, DEFAULTS, DEGREES, detailCode, GRADES, miles, postedLane, ROLES, staffRole, stepWords, usd, view, yearText,
} from "@/lib/pay";
import { isDegree, laneOf, payAt, rowFor, toggle } from "@/lib/schedule";
import type { Degree, District as Place, Filters, Full, PaidCell, PaidDegree, Role, Sheet, StaffRole, StateData } from "@/lib/types";

type Line = { key: string; name: string; pay: number; sub?: string; guess?: boolean; on?: boolean; go?: () => void };

/** One district: its printed schedule, a calculator, what staff are paid, and its neighbours. */
export default function District({ d, state, stateName, f, back, onBack, onOpen }: {
  d: Place; state: StateData; stateName: string; f: Filters; back: string; onBack: () => void; onOpen: (id: string) => void;
}) {
  const [full, setFull] = useState<Record<string, Full> | null>(null);
  const [broken, setBroken] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const load = () => { setBroken(false); loadFull(state.a).then(setFull, () => setBroken(true)); };
  useEffect(load, [state.a]);
  useEffect(() => {
    const was = document.title;
    document.title = `${d.n} teacher pay | teachers.fyi`;
    scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
    return () => { document.title = was; };
  }, [d]);

  const own = full?.[d.i];
  const page = own?.s || !d.p?.teacher ? own : { ...own, s: full?.["*"]?.s }; // on the state's own schedule
  const jobs = Object.keys(page?.s ?? {}) as StaffRole[];
  const [job, setJob] = useState<StaffRole>(staffRole(f.role) ?? "teacher");
  const role = jobs.includes(job) ? job : jobs[0];
  const found = role && page?.s?.[role];
  const sheet = found === "teacher" ? (page!.s!.teacher as Sheet) : found;
  const years = [sheet && `Posted schedule for ${yearText(sheet.y)}`, d.a && `actual pay for ${yearText(d.ay ?? "")}`, d.l && `staff records for ${yearText(d.l.y)}`, d.o && state.own && `state figures for ${yearText(state.own.y)}`].filter(Boolean).join(", ");

  return (
    <div className="district">
      <div className="d-head">
        <div>
          <button type="button" className="backlink" onClick={onBack}>Back to {back}</button>
          <h1 ref={title} tabIndex={-1}>{d.n}</h1>
          <p>{[d.c, stateName].filter(Boolean).join(", ")}{years && `. ${years[0].toUpperCase()}${years.slice(1)}.`}</p>
        </div>
        {sheet && jobs.length > 1 && (
          <div className="seg" role="group" aria-label="Schedule for">
            {jobs.map((j) => <button key={j} type="button" aria-pressed={j === role} onClick={() => setJob(j)}>{ROLES[j]}</button>)}
          </div>
        )}
      </div>
      {broken ? <p className="empty">The schedule didn&rsquo;t load. <button type="button" className="link" onClick={load}>Try again</button></p>
        : !full ? <p className="empty">Loading the schedule</p>
          : sheet && role ? <Schedule key={d.i + role} sheet={sheet} d={d} role={role} f={f} adds={role === "teacher" ? page?.x ?? [] : []} note={state.postedNote} />
            : <p className="empty">We don&rsquo;t have this district&rsquo;s posted schedule yet.{d.a || d.l ? " Here is what its staff are paid." : ""}</p>}
      <Paid d={d} state={state} full={page} />
      <Schools key={d.i} d={d} a={state.a} picked={f.school} />
      <Nearby d={d} state={state} f={f} onOpen={onOpen} />
    </div>
  );
}

function Schedule({ sheet, d, role, f, adds, note }: { sheet: Sheet; d: Place; role: StaffRole; f: Filters; adds: [string, number][]; note: string }) {
  const posted = d.p?.[role];
  const want = posted && postedLane(posted, f.degree);
  const [lane, setLane] = useState(() => laneOf(sheet, want?.found));
  const [row, setRow] = useState(() => rowFor(sheet, f.exp < 0 ? 10 : f.exp));
  const [on, setOn] = useState<number[]>([]);
  const names = adds.map(([n]) => n);
  const base = payAt(sheet.l[lane][1], row);
  const extra = on.reduce((n, i) => n + adds[i][1], 0);
  const total = (base ?? 0) + extra;
  const enough = sheet.r.length >= 6;
  const pays = sheet.l[lane][1];
  let printed = row; // the row the figure is printed on: a lane that has ended keeps its last one
  while (printed > 0 && pays[printed] == null) printed--;
  const where = sheet.yrs ? (row === 0 && sheet.r[0] === "0" ? "New" : `${sheet.r[row]} years`) : `Step ${sheet.r[row]}`;

  return (
    <>
      {enough && (
        <div className="d-top">
          <section className="calc" aria-label="Pay calculator">
            <div><p className="calc-mute">You&rsquo;d be paid</p><p className="calc-total num" aria-live="polite">{base == null ? "–" : usd(total)}</p></div>
            {extra > 0 && base != null && (
              <div>
                <div className="split-bar"><span style={{ width: `${(base / total) * 100}%` }} /><span /></div>
                <div className="split-key num"><span>Schedule {usd(base)}</span><span>Extras {usd(extra)}</span></div>
              </div>
            )}
            <label className="calc-field">Education
              <select value={lane} onChange={(e) => setLane(Number(e.target.value))}>{sheet.l.map(([n], i) => <option key={i} value={i}>{laneName(n)}</option>)}</select>
            </label>
            <label className="calc-field"><span className="between"><span>{sheet.yrs ? "Years taught" : "Step"}</span><span className="num">{where}</span></span>
              <input type="range" min={0} max={sheet.r.length - 1} value={row} aria-valuetext={where} onChange={(e) => setRow(Number(e.target.value))} />
            </label>
            {printed < row && <p className="calc-mute small">This lane tops out at {sheet.yrs ? `${sheet.r[printed]} years` : `step ${sheet.r[printed]}`}.</p>}
            {!sheet.yrs && <p className="calc-mute small">New teachers usually start at the first step. Districts decide how earlier years count.</p>}
            {adds.length > 0 && (
              <div className="adds">
                {adds.map(([n, v], i) => (
                  <label key={i}><input type="checkbox" checked={on.includes(i)} onChange={() => setOn(toggle(on, i, names))} /><span>{n}</span><span className="num">+{usd(v)}</span></label>
                ))}
                {names.filter(isDegree).length > 1 && <p className="calc-mute small">Only one degree extra counts at a time.</p>}
              </div>
            )}
          </section>
          <Chart sheet={sheet} lane={lane} row={row} onRow={setRow} />
        </div>
      )}
      <section>
        <div className="d-title"><h2>Full schedule</h2><a href={sheet.u} target="_blank" rel="noreferrer">See the source</a></div>
        <div className="sheet" tabIndex={0} role="region" aria-label="Full schedule, scrolls sideways">
          <table>
            <thead><tr><th scope="col">{sheet.yrs ? "Years" : "Step"}</th>{sheet.l.map(([n], i) => <th key={i} scope="col" className={i === lane && enough ? "on" : ""}>{laneName(n)}</th>)}</tr></thead>
            <tbody>
              {sheet.r.map((t, r) => (
                <tr key={r}><th scope="row">{sheet.yrs && t === "0" ? "New" : t[0].toUpperCase() + t.slice(1)}</th>
                  {sheet.l.map(([, pays], i) => <td key={i} className={"num" + (enough && i === lane && r === printed ? " here" : "")}>{pays[r] == null ? "" : usd(pays[r])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="foot">As the source prints it for {yearText(sheet.y)}. {!enough && "The source lists only some years. "}{sheet.counted && "Its steps have no names, so they are numbered here in order. "}{note}</p>
      </section>
    </>
  );
}
const laneName = (n: string) => n.replace(/\bOR\b/g, "or").replace(/\+/g, " + ").replace(/\s+/g, " ").trim();

function Chart({ sheet, lane, row, onRow }: { sheet: Sheet; lane: number; row: number; onRow: (r: number) => void }) {
  const W = 860, H = 400, L = 92, R = 24, T = 20, B = 48;
  const n = sheet.r.length - 1;
  const { min, max, grid } = useMemo(() => {
    const all = sheet.l.flatMap(([, p]) => p.filter((x): x is number => x != null));
    const lo = Math.min(...all), hi = Math.max(...all);
    const gap = [2, 5, 10, 20, 50].map((k) => k * 1000).find((g) => (hi - lo) / g <= 5) ?? 50000;
    const a = Math.floor(lo / gap) * gap, b = Math.max(Math.ceil(hi / gap) * gap, a + gap);
    return { min: a, max: b, grid: Array.from({ length: Math.round((b - a) / gap) + 1 }, (_, i) => a + i * gap) };
  }, [sheet]);
  // Space rows by their real years where every label is one.
  const at = sheet.yrs && sheet.r.every((t) => /^\d+$/.test(t)) ? sheet.r.map(Number) : sheet.r.map((_, i) => i);
  const x = (r: number) => L + ((at[r] - at[0]) / (at[n] - at[0])) * (W - L - R), y = (v: number) => H - B - ((v - min) / (max - min)) * (H - T - B);
  const line = (p: (number | null)[]) => p.reduce((s, v, i) => (v == null ? s : s + `${s ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`), "");
  const own = sheet.l[lane][1], ends = own.reduce<number>((e, v, i) => (v == null ? e : i), 0);
  const every = Math.max(1, Math.ceil(n / 8));
  const here = payAt(sheet.l[lane][1], row);
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const to = ((e.clientX - box.left) / box.width) * W;
    onRow(at.reduce((best, _, i) => (Math.abs(x(i) - to) < Math.abs(x(best) - to) ? i : best), 0));
  };
  return (
    <section className="chart">
      <div><h2>Pay by {sheet.yrs ? "years taught" : "step"}</h2><p className="mute">{laneName(sheet.l[lane][0])}{sheet.l.length > 1 && ", with the other lanes behind it"}</p></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Line chart of pay by ${sheet.yrs ? "year" : "step"} for each education lane`} onPointerDown={pick}>
        {grid.map((g) => <g key={g}><line x1={L} x2={W - R} y1={y(g)} y2={y(g)} className="grid" /><text x={L - 10} y={y(g)} dy="0.35em" textAnchor="end">${g / 1000}k</text></g>)}
        {sheet.r.map((t, i) => (i % every === 0 ? <text key={i} x={x(i)} y={H - 10} textAnchor="middle">{sheet.yrs && t === "0" ? "New" : t}</text> : null))}
        {sheet.l.map(([, p], i) => (i === lane ? null : <path key={i} d={line(p)} className="other" />))}
        <line x1={x(row)} x2={x(row)} y1={T} y2={H - B} className="now" />
        <path d={line(own)} className="main" />
        {ends < n && <line x1={x(ends)} x2={x(n)} y1={y(own[ends]!)} y2={y(own[ends]!)} className="flat" />}
        {here != null && <circle cx={x(row)} cy={y(here)} r={7} />}
      </svg>
    </section>
  );
}

const Bars = ({ title, lines, wide }: { title: string; lines: Line[]; wide?: boolean }) => {
  const top = Math.max(...lines.map((l) => l.pay));
  return (
    <section className={"lines" + (wide ? " wide" : "")}>
      <h3>{title}</h3>
      {lines.map((l) => (
        <div key={l.key} className={l.on ? "on" : ""}>
          <span>{l.go ? <button type="button" className="link" onClick={l.go}>{l.name}</button> : l.name}{l.sub && <small>{l.sub}</small>}</span>
          <span><i style={{ width: `${(l.pay / top) * 100}%` }} /></span>
          <span className="num">{l.guess && "≈ "}{usd(l.pay)}</span>
        </div>
      ))}
    </section>
  );
};
const staff = (n: number | null | undefined) => (n == null ? undefined : `${n.toLocaleString("en-US")} staff`);

const LEVELS = Object.keys(DEGREES) as Degree[];
/** The state's figures, then the district's own staff records where we hold them too. */
function Paid({ d, state, full }: { d: Place; state: StateData; full?: Full }) {
  return (
    <>
      <PaidLists d={d} state={state} j={full?.j ?? {}} />
      {d.l && <PaidLists d={{ ...d, a: d.l.a, ay: d.l.y, au: d.l.url, an: d.l.note, o: undefined }} state={{ ...state, kind: "median", est: undefined, detail: undefined, own: undefined, from: undefined }} j={full?.k ?? {}} title="What its staff records show" />}
    </>
  );
}
function PaidLists({ d, state, j, title = "What staff are paid" }: { d: Place; state: StateData; j: Record<string, [number, number | null]>; title?: string }) {
  const all = d.a?.teacher;
  const line = (key: string, name: string, c?: PaidCell | [number, number | null]): Line[] => (c ? [{ key, name, pay: c[0], sub: staff(c[1]), guess: !!state.est }] : []);
  const theirs = state.own && d.o && (["teacher", "admin", "support"] as const).flatMap((r) => line(r, ROLES[r], d.o![r] ? [d.o![r]!, null] : undefined));
  if (!d.a && !Object.keys(j).length && !theirs?.length) return null;
  const named = [...bandsOf(state), "early", "late"] as const;
  const byYears = (k: PaidDegree) => named.flatMap((b) => line(b, bandWords(b), all?.[k]?.[b]));
  const bands = byYears("a");
  // New York splits years only within each level of education.
  const within = bands.length ? [] : LEVELS.map((k): [string, Line[]] => [`${DEGREES[k]}, by years taught`, byYears(k)]);
  const degrees = LEVELS.flatMap((k) => line(k, DEGREES[k], all?.[k]?.All));
  const grades = Object.entries(GRADES).flatMap(([k, t]) => line(k, t, j[`teacher.${k}`]));
  const subjects = (Object.keys(ROLES) as Role[]).filter((r) => r !== "teacher" && staffRole(r) === "teacher").flatMap((r) => line(r, ROLES[r].replace(/ teacher$/, ""), j[r]));
  const jobs = (Object.keys(ROLES) as Role[]).filter((r) => r === "teacher" || staffRole(r) !== "teacher")
    .flatMap((r) => line(r, ROLES[r], detailCode({ ...DEFAULTS, role: r }) ? j[r] : d.a?.[r as StaffRole]?.a?.All)).sort((a, b) => b.pay - a.pay);
  const lists: [string, Line[]][] = [["By years taught", bands], ...within, ["By education", degrees], ["By grades taught", grades], ["By subject", subjects.sort((a, b) => b.pay - a.pay)], ["By job", jobs]];
  const shown = lists.filter(([, l]) => l.length > 1 || (l === jobs && l.length));
  const kinds = new Set([state.kind, ...Object.keys(j).map((k) => state.detail?.[k.split(".")[0] as Role] ?? state.kind)]);
  const kind = kinds.size > 1 ? "Medians or averages, as the state reports them," : state.kind === "median" ? "Median pay" : "Average pay";
  return (
    <>
      {shown.length > 0 && (
        <section>
          <div className="d-title"><h2>{title}</h2>{(d.au ?? state.paidUrl) && <a href={d.au ?? state.paidUrl} target="_blank" rel="noreferrer">See the source</a>}</div>
          <p className="mute">{kind} in {yearText(d.ay ?? "")}. {d.an ?? state.paidNote}</p>
          <div className="line-grid">{shown.map(([t, l]) => <Bars key={t} title={t} lines={l} />)}</div>
        </section>
      )}
      {state.own && !!theirs?.length && (
        <section>
          <div className="d-title"><h2>What the state reports</h2><a href={state.own.url} target="_blank" rel="noreferrer">See the source</a></div>
          <p className="mute">{state.own.kind === "median" ? "Median" : "Average"} pay in {yearText(state.own.y)}. {state.own.note}{shown.length > 0 && " It can differ from the figures above because the year and the staff counted differ."}</p>
          <div className="line-grid"><Bars title="By job" lines={theirs} /></div>
        </section>
      )}
    </>
  );
}

const FEW = 12, SCHOOL_SOURCE = "https://catalog.data.gov/dataset/ccd-school-level-finance-survey-slfs-data-school-2022-2023";
/** Average teacher pay at each school, where federal finance data has it. */
function Schools({ d, a, picked }: { d: Place; a: string; picked: string }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    loadSchools(a).then((rows) => live && setLines(rows.flatMap(([name, id, pay, n], i): Line[] => (id === d.i && pay ? [{ key: String(i), name, pay, sub: `${n} teachers`, guess: true, on: name === picked }] : [])).sort((a, b) => Number(!!b.on) - Number(!!a.on) || b.pay - a.pay)), () => {});
    return () => { live = false; };
  }, [d, a, picked]);
  if (!lines.length) return null;
  return (
    <section className="by-school">
      <div className="d-title"><h2>Average pay by school</h2><a href={SCHOOL_SOURCE} target="_blank" rel="noreferrer">See the source</a></div>
      <p className="mute">Estimated from federal school finance data for 2022–23: each school&rsquo;s teacher salaries divided by its full-time positions. Includes extra pay and substitutes.</p>
      <Bars wide title={`${lines.length} ${lines.length === 1 ? "school" : "schools"}`} lines={all ? lines : lines.slice(0, FEW)} />
      {!all && lines.length > FEW && <button type="button" className="btn-line more" onClick={() => setAll(true)}>Show all {lines.length}</button>}
    </section>
  );
}

function Nearby({ d, state, f, onOpen }: { d: Place; state: StateData; f: Filters; onOpen: (id: string) => void }) {
  const near = useMemo(() => {
    if (d.x == null || d.y == null) return null;
    const pick = (kind: "posted" | "paid") => {
      const v = view(state, { ...DEFAULTS, loc: state.a, exp: f.exp < 0 ? 10 : f.exp, degree: f.degree, kind });
      const me = v.hits.find((h) => h.d.i === d.i);
      if (!me || v.kind !== kind) return null;
      const others = v.hits.flatMap((h) => {
        if (h === me || h.d.x == null || h.d.y == null) return [];
        const far = miles(d.x!, d.y!, h.d.x, h.d.y);
        return far <= 60 ? [{ h, far }] : [];
      }).sort((a, b) => a.far - b.far).slice(0, 7);
      return { v, me, others };
    };
    const posted = pick("posted"), paid = pick("paid");
    return posted && posted.others.length >= 3 ? posted : paid && paid.others.length ? paid : posted;
  }, [d, state, f.exp, f.degree]);
  if (!near || !near.others.length) return null;
  const { v, me, others } = near;
  const years = v.kind === "posted" ? stepWords(v.exp).toLowerCase() : v.exp < 0 ? "all years" : stepWords(v.exp).toLowerCase();
  const lines = [{ h: me, far: 0 }, ...others].sort((a, b) => b.h.f.pay - a.h.f.pay).map(({ h, far }): Line => ({
    key: h.d.i, name: h.d.n, pay: h.f.pay, on: h === me, sub: far ? `${Math.max(1, Math.round(far))} mi` : undefined, guess: !!h.f.guess, go: h === me ? undefined : () => onOpen(h.d.i),
  }));
  const lane = f.degree ? DEGREES[f.degree].toLowerCase() : v.kind === "posted" ? "bachelor's" : "";
  return (
    <div className="nearby">
      <Bars wide title="Closest districts" lines={lines} />
      <p className="foot">Teachers, {[v.kind === "posted" ? "posted schedule" : "actual pay", years, lane].filter(Boolean).join(", ")}.{lines.some((l) => l.guess) && " ≈ means a close match rather than an exact lane or year."}</p>
    </div>
  );
}
