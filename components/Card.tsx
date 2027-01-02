"use client";
import { forwardRef } from "react";
import { isLocal, bandOf, bandsOf, bandText, DEGREES, kay, paidCells, paidOf, postedFigure, paidKind, ownFigure, paidSource, postedLane, RAMP, ROLES, staffRole, STEPS, stepText, usd, yearText, type View } from "@/lib/pay";
import type { Detail, District, Filters, StateData } from "@/lib/types";
import { Close } from "./Icons";

type Bar = { v: number | null; t: string; on: boolean };
const Bars = ({ bars }: { bars: Bar[] }) => {
  const top = Math.max(...bars.map((b) => b.v ?? 0), 1);
  return (
    <div className="bars">
      {bars.map((b) => (
        <div key={b.t}>
          <span className="num">{b.v ? kay(b.v).slice(1) : "–"}</span>
          <span style={{ height: b.v ? Math.round((b.v / top) * 52) : 0, background: b.on ? RAMP[4] : RAMP[1] }} />
          <span>{b.t}</span>
        </div>
      ))}
    </div>
  );
};

export const DistrictCard = forwardRef<HTMLDivElement, { d: District; f: Filters; detail: Detail | null; view: View; state: StateData; onClose: () => void; onOpen: () => void }>(
  function DistrictCard({ d, f, detail, view, state, onClose, onOpen }, ref) {
    const role = staffRole(f.role);
    const posted = role ? d.p?.[role] : undefined, paid = paidOf(d, f, detail, isLocal(state, f))?.r;
    const kind = paidKind(state, f, detail);
    const who = (f.role === "elemclass" ? "Elementary classroom teacher" : ROLES[detail ? f.role : (role ?? f.role)]) + "s";
    const cells = paid && paidCells(paid, f.degree)?.cells;
    const all = paid?.a?.All, from = paidSource(state, d, f), own = ownFigure(state, d, f);
    let bars: Bar[] = [], year = "", also = "", note = "", href = "";
    if (view.kind === "posted" && posted) {
      const lane = postedLane(posted, f.degree);
      const show = [0, 5, 10, 20, STEPS[STEPS.length - 1]];
      if (!show.includes(view.exp)) show.splice(show.findIndex((y) => y > view.exp), 0, view.exp);
      bars = show.map((y) => ({ v: lane.found[STEPS.indexOf(y)], t: stepText(y) + (y && y < 99 ? " yr" : ""), on: y === view.exp }));
      year = `${yearText(posted.y)} schedule, ${DEGREES[lane.degree].toLowerCase()}`;
      href = posted.u;
      if (all) also = `${who} here were paid ${usd(all[0])}${kind === "median" ? " at the median" : " on average"} in ${yearText(from.y)}.`;
    } else if (view.kind === "paid" && cells) {
      bars = bandsOf(state).filter((b) => cells[b]).map((b) => ({ v: cells[b]![0], t: bandText(b), on: b === bandOf(view.exp, bandsOf(state)) }));
      if (bars.length < 2) bars = [];
      year = `${kind === "median" ? "Median" : "Average"} paid in ${yearText(from.y)}`;
      href = from.url;
      const start = postedFigure(posted, 0, f.degree);
      if (start) also = `Its ${yearText(posted!.y)} schedule starts at ${usd(start.pay)}.`;
      if (!bars.length && cells.All) note = `${usd(cells.All[0])} across ${cells.All[1] == null ? "all years" : `${cells.All[1].toLocaleString("en-US")} staff`}.`;
    } else if (view.kind === "paid" && own && d.l) href = d.l.url;
    else note = `No ${view.kind === "posted" ? "schedule" : "paid figure"} here for this role yet.`;
    return (
      <div className="card" ref={ref}>
        <button type="button" className="card-x" aria-label="Close" onClick={onClose}><Close /></button>
        <div className="card-text">
          <h2>{d.n}</h2>
          <p className="mute">{[f.school && f.district === d.i ? f.school : d.c, year].filter(Boolean).join(" · ")}</p>
          {(note || also || own) && <p>{[note, also, own && `${own}.`].filter(Boolean).join(" ")}</p>}
          {href && <p><a href={href} target="_blank" rel="noreferrer">Source</a></p>}
        </div>
        {bars.length > 0 && <Bars bars={bars} />}
        <button type="button" className="btn-ink" onClick={onOpen}>Open district</button>
      </div>
    );
  },
);

/** A state or city picked on the national map. */
export type Brief = { title: string; sub: string; lines: string[]; source?: string; go?: { label: string; on: () => void } };
export const PlaceCard = forwardRef<HTMLDivElement, { b: Brief; onClose: () => void }>(function PlaceCard({ b, onClose }, ref) {
  return (
    <div className="card place" ref={ref} role="region" aria-label={b.title}>
      <button type="button" className="card-x" aria-label="Close" onClick={onClose}><Close /></button>
      <div className="card-text">
        <h2>{b.title}</h2>
        {b.sub && <p className="mute">{b.sub}</p>}
        {b.lines.map((t) => <p key={t}>{t}</p>)}
        {b.source && <p><a href={b.source} target="_blank" rel="noreferrer">Source</a></p>}
      </div>
      {b.go && <button type="button" className="btn-ink" onClick={b.go.on}>{b.go.label}</button>}
    </div>
  );
});
