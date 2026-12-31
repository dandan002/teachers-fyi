import type { NextConfig } from "next";

// STATIC=1 builds plain files with no server, so sentence search uses word matching only.
// Pages are .tsx and the one server route is .ts, which is how the static build leaves it out.
const still = process.env.STATIC === "1";
const config: NextConfig = {
  reactStrictMode: true,
  env: { AI_SEARCH: still ? "" : "1" },
  ...(still ? { output: "export", pageExtensions: ["tsx"] } : {}),
};
export default config;
