import { DEFAULT_MODEL, MODELS, readWith, type Model } from "@/lib/gateway";
import type { Reading } from "@/lib/reading";

/**
 * Reads one question with a language model and returns filters, never pay.
 * Questions are not logged. Recent answers stay in this process's memory so a
 * repeated question isn't paid for twice.
 */
const MAX = 300, PER_MINUTE = 20, KEPT = 500;
const answers = new Map<string, Reading>();
const visits = new Map<string, { n: number; until: number }>();

/** A first line of defence for one server. The firewall rule in the README covers the rest. */
function tooMany(ip: string) {
  const now = Date.now();
  const v = visits.get(ip);
  if (!v || v.until < now) { visits.set(ip, { n: 1, until: now + 60_000 }); return false; }
  return ++v.n > PER_MINUTE;
}
const none = (status: number) => new Response(null, { status });

export async function POST(req: Request) {
  const now = Date.now();                    // addresses older than a minute go first, whatever happens next
  for (const [k, v] of visits) if (v.until < now) visits.delete(k);
  // On Vercel the project signs in with its own short-lived token, so no key has to be stored.
  const key = process.env.AI_GATEWAY_API_KEY || (process.env.AI_ON === "1" ? req.headers.get("x-vercel-oidc-token") : null);
  if (!key) return none(501);
  if (req.headers.get("sec-fetch-site") === "cross-site") return none(403);
  const body = await req.json().catch(() => null) as { q?: unknown } | null;
  const q = typeof body?.q === "string" ? body.q.trim() : "";
  if (!q || q.length > MAX) return none(400);

  const same = q.toLowerCase().replace(/\s+/g, " ");
  const known = answers.get(same);
  if (known) return Response.json(known);
  if (tooMany(req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "?")) return none(429);

  const model = (process.env.AI_MODEL && Object.hasOwn(MODELS, process.env.AI_MODEL) ? process.env.AI_MODEL : DEFAULT_MODEL) as Model;
  try {
    const { reading } = await readWith(model, q, key, { ms: 2200, keepNothing: process.env.AI_KEEP_NOTHING !== "0", url: process.env.AI_GATEWAY_URL });
    if (!reading) return none(502);
    answers.set(same, reading);
    if (answers.size > KEPT) answers.delete(answers.keys().next().value!);
    return Response.json(reading);
  } catch (e) {
    console.error("read:", e instanceof Error ? e.message : "failed"); // the reason, never the question
    return none(502);
  }
}
