import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { ask } from "@/lib/ask";
import { MODELS, readWith, type Model } from "@/lib/gateway";
import { resolve } from "@/lib/reading";
import { fresh, index, questions, schoolsOf, states, wrong, type Question } from "./score";

/**
 * Run with "npm run score". Without a key it scores word matching only, for free.
 * With the key it asks every model all 200 questions. SET=fresh asks the 60 fresh ones. MODEL picks one model, LIMIT the first few questions.
 * Pass mark: 190 of 200 right, and 95% of answers within a second.
 */
const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || "";
const all = process.env.SET === "fresh" ? fresh : questions;
const set = all.slice(0, Number(process.env.LIMIT) || all.length);
const percentile = (v: number[], p: number) => Math.round([...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0);

async function scoreModel(model: Model) {
  const ms: number[] = [], misses: string[] = [], queue = [...set];
  let cost = 0, failed = 0;
  const one = async (x: Pick<Question, "q" | "want">) => {
    const r = await readWith(model, x.q, key, { ms: 15_000, keepNothing: process.env.AI_KEEP_NOTHING !== "0", url: process.env.AI_GATEWAY_URL });
    ms.push(r.ms);
    cost += (r.in * MODELS[model].in + r.out * MODELS[model].out) / 1e6;
    if (!r.reading) throw new Error("unreadable reply");
    const w = wrong((await resolve(r.reading, states, index, schoolsOf)).filters, x.want);
    if (w.length) misses.push(`${x.q} | ${w.join("; ")}`);
  };
  // Four at a time, so the times stay close to what one visitor sees.
  const worker = async () => {
    for (let x = queue.shift(); x; x = queue.shift()) {
      try { await one(x); } catch (e) { failed++; misses.push(`${x.q} | ${e instanceof Error ? `${e.message} ${e.cause ?? ""}` : "failed"}`); }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const per = ((cost / set.length) * 1000).toFixed(2);
  return { misses, line: `${model}: ${set.length - misses.length} of ${set.length} right, ${failed} failed, half within ${percentile(ms, 0.5)} ms, 95% within ${percentile(ms, 0.95)} ms, $${per} per 1,000 searches` };
}

test("score", async () => {
  const words: string[] = [];
  for (const { q, want } of set) {
    const w = wrong((await ask(q, states, index, schoolsOf)).filters, want);
    if (w.length) words.push(`${q} | ${w.join("; ")}`);
  }
  const report = [`word matching: ${set.length - words.length} of ${set.length} right`];
  const details = ["", "word matching", ...words];
  const models = key ? (Object.keys(MODELS) as Model[]).filter((m) => !process.env.MODEL || m === process.env.MODEL) : [];
  for (const m of models) {
    const r = await scoreModel(m);
    report.push(r.line);
    details.push("", m, ...r.misses);
  }
  console.log(report.join("\n"));
  writeFileSync("score.txt", [...report, ...details].join("\n") + "\n");
});
