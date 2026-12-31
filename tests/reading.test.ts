import { expect, test } from "vitest";
import { ask } from "@/lib/ask";
import { clean, resolve, type Reading } from "@/lib/reading";
import { index, questions, schoolsOf, states, wrong } from "./score";

const blank: Reading = { role: "", grades: "", degree: "", years: -1, min_pay: 0, pay: "", place_type: "", place: "", state: "", unused: [] };

test("200 different questions", () => expect(new Set(questions.map((x) => x.q)).size).toBe(200));

test("a correct reading always becomes the right filters", async () => {
  const bad: string[] = [];
  for (const { q, want, read } of questions) {
    const [place_type, place, state] = read.place;
    const r = { ...blank, role: want.role ?? "", grades: want.grades ?? "", degree: want.degree ?? "", years: read.years, min_pay: want.min ?? 0, pay: want.kind ?? "", place_type, place, state, unused: read.unused };
    const a = await resolve(clean(r, q)!, states, index, schoolsOf);
    const w = wrong(a.filters, want);
    if (w.length || a.unused?.join() !== read.unused.join()) bad.push(`${q} | ${w.join("; ")} | ${a.unused}`);
  }
  expect(bad).toEqual([]);
});

test("word matching, the fallback, doesn't get worse", async () => {
  let right = 0;
  for (const { q, want } of questions) if (!wrong((await ask(q, states, index, schoolsOf)).filters, want).length) right++;
  console.log(`word matching: ${right} of 200`);
  expect(right).toBeGreaterThanOrEqual(165);
});

test("a place without its state goes to the biggest one", async () => {
  const at = async (place_type: Reading["place_type"], place: string) => (await resolve({ ...blank, place_type, place }, states, index, schoolsOf)).filters;
  expect(await at("city", "Raleigh")).toMatchObject({ loc: "NC", near: "Raleigh" });
  expect(await at("school", "Plano East")).toMatchObject({ loc: "TX", district: "4835100" });
  expect(await at("district", "Dallas Independent School District")).toMatchObject({ loc: "TX" });
});

test("a place we don't have is handed back, and the state still counts", async () => {
  const a = await resolve({ ...blank, place_type: "city", place: "Atlantis", state: "TX" }, states, index, schoolsOf);
  expect(a.filters).toMatchObject({ loc: "TX", near: "" });
  expect(a.unused).toEqual(["Atlantis"]);
});

test("a bad reply is cleaned up or refused", () => {
  expect(clean("no", "q")).toBeNull();
  expect(clean([], "q")).toBeNull();
  const r = clean({ role: "astronaut", grades: "high", degree: "m", years: 400, min_pay: 7, pay: "paid", place_type: "moon", place: 5, state: "Texas", unused: ["free lunch", "<b>made up</b>", 3] }, "Free lunch for teachers");
  expect(r).toEqual({ ...blank, grades: "high", degree: "m", pay: "paid", unused: ["free lunch"] });
  expect(clean({ role: "nurse", grades: "high" }, "q")).toMatchObject({ role: "nurse", grades: "" });
});
