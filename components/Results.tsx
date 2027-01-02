"use client";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { kay, usd } from "@/lib/pay";

export type Row = { id: string; name: string; sub: string; also?: string; pay: number; guess: boolean; lo: number | null; hi: number | null };
const FIRST = 50;

/** The ranked list. Bars share one scale, so rows compare at a glance. */
function Results({ rows, rest = [], columns, selected, onPick, pinned }: {
  rows: Row[];
  /** Shown after the ranked ones, in their own order. */
  rest?: Row[];
  columns: [string, string, string];
  selected: string;
  onPick: (id: string) => void;
  pinned?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => setAll(false), [rows]);
  const at = rows.findIndex((r) => r.id === selected);
  const shown = all || at >= FIRST ? rows : rows.slice(0, FIRST);
  useEffect(() => {
    const tr = body.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const box = tr?.closest<HTMLElement>(".rows");
    if (!tr || !box || box.scrollHeight <= box.clientHeight) return;
    const top = tr.offsetTop, view = box.scrollTop;
    if (top < view + 40 || top + tr.offsetHeight > view + box.clientHeight) box.scrollTo({ top: top - box.clientHeight / 2 });
  }, [selected, rows]);

  const lows = rows.map((r) => Math.min(r.lo ?? r.pay, r.pay)), highs = rows.map((r) => Math.max(r.hi ?? r.pay, r.pay));
  const min = Math.min(...lows), max = Math.max(...highs), span = max - min || 1;
  const x = (n: number) => ((n - min) / span) * 100;
  const bars = columns[2] !== "";

  return (
    <div className="rows">
      {pinned}
      <table>
        <thead><tr><th scope="col">{columns[0]}</th><th scope="col" className="right" aria-sort="descending">{columns[1]} ↓</th>{bars && <th scope="col" className="range-col">{columns[2]}</th>}</tr></thead>
        <tbody ref={body}>
          {shown.map((r) => (
            <tr key={r.id} aria-selected={r.id === selected} onClick={() => onPick(r.id)}>
              <th scope="row"><button type="button" className="link">{r.name}</button><div className="mute">{r.sub}</div>{r.also && <div className="mute">{r.also}</div>}</th>
              <td className="right pay num">{r.guess && <span title="About. See the note under the list.">≈ </span>}{usd(r.pay)}</td>
              {bars && (
                <td className="range-col">
                  {r.lo != null && r.hi != null && r.hi > r.lo && (
                    <>
                      <div className="range"><span style={{ left: `${x(r.lo)}%`, width: `${Math.max(x(r.hi) - x(r.lo), 1)}%` }} /><i style={{ left: `calc(${x(r.pay)}% - 2px)` }} /></div>
                      <div className="ends num"><span>{kay(r.lo)}</span><span>{kay(r.hi)}</span></div>
                    </>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {rest.length > 0 && (
        <table>
          <thead><tr><th scope="col">Not ranked, A to Z</th><th scope="col" className="right">Reported or estimated</th></tr></thead>
          <tbody>
            {rest.map((r) => (
              <tr key={r.id} aria-selected={r.id === selected} onClick={() => onPick(r.id)}>
                <th scope="row"><button type="button" className="link">{r.name}</button><div className="mute">{r.sub}</div></th>
                <td className="right pay num">{r.guess && <span title="About. See the note under the list.">≈ </span>}{usd(r.pay)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {shown.length < rows.length && <button type="button" className="btn-line more" onClick={() => setAll(true)}>Show all {rows.length.toLocaleString("en-US")}</button>}
    </div>
  );
}
export default memo(Results);
