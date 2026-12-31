const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const SearchIcon = ({ size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" {...line}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;
export const Chevron = () => <svg width="14" height="14" viewBox="0 0 24 24" {...line} strokeWidth={2}><path d="m6 9 6 6 6-6" /></svg>;
export const Close = () => <svg width="16" height="16" viewBox="0 0 24 24" {...line} strokeWidth={2}><path d="M6 6l12 12M18 6 6 18" /></svg>;
export const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" {...line} strokeWidth={2}><path d="M12 5v14M5 12h14" /></svg>;
export const Minus = () => <svg width="18" height="18" viewBox="0 0 24 24" {...line} strokeWidth={2}><path d="M5 12h14" /></svg>;
