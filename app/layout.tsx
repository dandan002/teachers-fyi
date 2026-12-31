import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import Legal from "@/components/Legal";
import "./globals.css";

const ui = localFont({ src: "./fonts/InterVariable.woff2", variable: "--f-ui", weight: "100 900" });
const display = localFont({ src: "./fonts/InterTightVariable.woff2", variable: "--f-display", weight: "100 900" });

export const metadata: Metadata = {
  title: "Explore teacher pay | teachers.fyi",
  description: "What school districts pay teachers, by role, degree and years taught, with a source for every figure.",
};
export const viewport: Viewport = { themeColor: "#f5f5f5" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${display.variable}`}>
      <body>{children}<Legal /></body>
    </html>
  );
}
