"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Chevron } from "./Icons";

export type Choice = { key: string; label: string; sub?: string };

/** A pill that opens a list you can type into. Used for Place and School. */
export default function Finder({ label, value, ringed, disabled, placeholder, find, onOpen, onPick }: {
  label: string;
  value: string;
  ringed?: boolean;
  disabled?: boolean;
  placeholder: string;
  find: (q: string) => Choice[];
  onOpen?: () => void;
  onPick: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [left, setLeft] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const choices = useMemo(() => (open ? find(q.trim()) : []), [open, q, find]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at]);

  const show = () => {
    const r = button.current!.getBoundingClientRect();
    setLeft(Math.max(12, Math.min(r.left, window.innerWidth - 332)) - r.left);
    setQ(""); setAt(0); setOpen(!open); onOpen?.();
  };
  const pick = (c?: Choice) => {
    if (!c) return;
    onPick(c.key); setOpen(false); button.current?.focus();
  };

  return (
    <div className="finder" ref={box}>
      <button ref={button} type="button" className={"pick" + (ringed ? " ringed" : "")} disabled={disabled} aria-haspopup="listbox" aria-expanded={open} onClick={show}>
        {label} <b>{value}</b><Chevron />
      </button>
      {open && (
        <div className="finder-pop" style={{ left }}>
          <input
            autoFocus type="text" role="combobox" aria-expanded aria-controls={id} aria-autocomplete="list" aria-label={placeholder}
            aria-activedescendant={choices[at] ? `${id}-${at}` : undefined}
            placeholder={placeholder} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(at + 1, choices.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(at - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); pick(choices[at]); }
              else if (e.key === "Escape") { setOpen(false); button.current?.focus(); }
              else if (e.key === "Tab") setOpen(false);
            }}
          />
          <ul role="listbox" id={id} ref={list} aria-label={label}>
            {choices.map((c, i) => (
              <li key={c.key} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(c)}>
                {c.label}{c.sub && <span>{c.sub}</span>}
              </li>
            ))}
          </ul>
          {!choices.length && <p>Nothing by that name.</p>}
        </div>
      )}
    </div>
  );
}
