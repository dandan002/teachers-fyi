import type { NextConfig } from "next";

// The site is static files for now: no server, no database.
const config: NextConfig = { output: "export", reactStrictMode: true };
export default config;
