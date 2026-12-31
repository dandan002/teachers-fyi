import { ask, type Answer } from "./ask";
import { loadIndex, loadSchools } from "./load";
import { clean, resolve, type Reading } from "./reading";

/** The longest a question waits for the model before word matching answers it. */
const PATIENCE = 2500;
let off = !process.env.AI_SEARCH;

async function read(q: string): Promise<Reading | null> {
  if (off) return null;
  try {
    const r = await fetch("/api/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q }), signal: AbortSignal.timeout(PATIENCE) });
    if (r.status === 404 || r.status === 501) off = true; // not set up here: don't ask again
    return r.ok ? clean(await r.json(), q) : null;
  } catch { return null; }
}

/** A sentence to filters: the model reads it, and word matching steps in when it can't. */
export async function search(q: string, states: { n: string; a: string }[]): Promise<Answer> {
  const [index, reading] = await Promise.all([loadIndex(), read(q)]);
  return reading ? resolve(reading, states, index, loadSchools) : ask(q, states, index, loadSchools);
}
