import { clean, PROMPT, SCHEMA, type Reading } from "./reading";

/**
 * Candidates for the 200-question test, all behind one Vercel AI Gateway sign-in. Prices are dollars per
 * million tokens at the first provider listed. Every provider here says it keeps no questions, which rules
 * out Muse Glimmer 1.5 for now.
 */
export const MODELS = {
  "openai/gpt-oss-20b": { order: ["groq", "bedrock"], in: 0.17, out: 0.36, effort: "low" },
  "openai/gpt-oss-120b": { order: ["groq", "bedrock"], in: 0.15, out: 0.6, effort: "low" },
  "deepseek/deepseek-v4.1-flash-1214": { order: ["particle", "togetherai", "baseten"], in: 0.05, out: 0.9, effort: "none" },
  "meta/muse-glimmer-30b": { order: ["togetherai"], in: 0.35, out: 1.5, effort: "none" },
} as const;
export type Model = keyof typeof MODELS;
export const DEFAULT_MODEL: Model = "deepseek/deepseek-v4.1-flash-1214";

export type Reply = { reading: Reading | null; ms: number; in: number; out: number };

/** One question to one model. Throws when the gateway refuses or runs out of time. */
export async function readWith(model: Model, q: string, key: string, o: { ms: number; keepNothing: boolean; url?: string }): Promise<Reply> {
  const m = MODELS[model], began = performance.now();
  const r = await fetch(`${o.url ?? "https://ai-gateway.vercel.sh"}/v1/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(o.ms),
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: PROMPT }, { role: "user", content: q }],
      temperature: 0,
      max_tokens: 700,
      reasoning: { effort: m.effort },
      response_format: { type: "json_schema", json_schema: { name: "filters", schema: SCHEMA } },
      providerOptions: { gateway: { order: m.order, only: m.order, ...(o.keepNothing ? { zeroDataRetention: true } : {}), disallowPromptTraining: true } },
    }),
  });
  if (!r.ok) {
    // The site's route logs only the message, so the gateway's own words go in cause, for the scoring script.
    const why = await r.json().catch(() => null) as { error?: { type?: string; message?: string } } | null;
    throw new Error(`gateway ${r.status}`, { cause: `${why?.error?.type ?? ""} ${(why?.error?.message ?? "").slice(0, 240)}`.trim() });
  }
  const body = await r.json() as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  let reading: Reading | null = null;
  try { reading = clean(JSON.parse(body.choices?.[0]?.message?.content ?? ""), q); } catch { /* not JSON */ }
  return { reading, ms: performance.now() - began, in: body.usage?.prompt_tokens ?? 0, out: body.usage?.completion_tokens ?? 0 };
}
