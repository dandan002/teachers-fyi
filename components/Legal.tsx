import type { ReactNode } from "react";
import { LEGAL } from "@/lib/legal";

/** Sits under every page. */
export default function Legal() {
  return <footer className="legal-links"><a href="/terms">Terms</a><a href="/privacy">Privacy</a></footer>;
}

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="app">
      <header><a href="/" className="mark">teachers.fyi</a></header>
      <main>
        <article className="legal">
          <h1>{title}</h1>
          <p className="mute">Effective {LEGAL.date}</p>
          {children}
        </article>
      </main>
    </div>
  );
}
