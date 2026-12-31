import { STEPS, TOP } from "./pay";
import type { Sheet, Steps } from "./types";

/** Lanes stop at different steps. Past its last step a lane keeps paying its last figure. */
export function payAt(pays: (number | null)[], row: number): number | null {
  for (let i = Math.min(row, pays.length - 1); i >= 0; i--) if (pays[i] != null) return pays[i];
  return null;
}

/** The row a number of years lands on: by year where the source lists years, else counting steps. */
export function rowFor(sheet: Sheet, years: number): number {
  const last = sheet.r.length - 1;
  if (years === TOP) return last;
  if (!sheet.yrs) return Math.min(years, last);
  let at = 0;
  sheet.r.forEach((t, i) => { if (parseFloat(t) <= years) at = i; });
  return at;
}

/** The printed column a summary lane was read from. */
export function laneOf(sheet: Sheet, steps: Steps | undefined): number {
  if (!steps) return 0;
  const near = (i: number) => STEPS.reduce((n, y, k) => {
    const want = steps[k], got = payAt(sheet.l[i][1], rowFor(sheet, y));
    return n + (want != null && got != null ? Math.abs(want - got) : 0);
  }, 0);
  const starts = sheet.l.map((_, i) => i).filter((i) => sheet.l[i][1].some((p) => p === steps[0]));
  return (starts.length ? starts : sheet.l.map((_, i) => i)).sort((a, b) => near(a) - near(b))[0] ?? 0;
}

/** Extras for a degree replace each other; other stipends add up. */
export const isDegree = (name: string) => /master|doctor|ph\.?d|specialist|educational|\b(BA|MA|MS|EdS)\b/i.test(name) && !/bilingual|special ed/i.test(name);
export function toggle(on: number[], i: number, names: string[]): number[] {
  if (on.includes(i)) return on.filter((x) => x !== i);
  return [...(isDegree(names[i]) ? on.filter((x) => !isDegree(names[x])) : on), i];
}
