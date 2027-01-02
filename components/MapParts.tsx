import { Minus, Plus } from "./Icons";
import type { Size, Tip } from "./pan";

export const ZoomButtons = ({ step }: { step: (k: number) => void }) => (
  <div className="zoom">
    <button type="button" aria-label="Zoom in" onClick={() => step(1.8)}><Plus /></button>
    <button type="button" aria-label="Zoom out" onClick={() => step(1 / 1.8)}><Minus /></button>
  </div>
);

/** The same words are in each shape's label, so screen readers skip this. */
export function MapTip({ tip, at, size }: { tip: Tip; at: [number, number]; size: Size }) {
  const low = at[1] < 110, x = Math.min(Math.max(at[0], 110), size[0] - 110);
  return (
    <div className="tip" aria-hidden="true" style={{ left: x, top: at[1] + (low ? 22 : -14), transform: `translate(-50%,${low ? "0" : "-100%"})` }}>
      <b>{tip.title}</b>{tip.pay && <span className="num">{tip.pay}</span>}{tip.sub && <small>{tip.sub}</small>}
    </div>
  );
}
