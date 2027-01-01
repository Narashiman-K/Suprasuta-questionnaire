// Small things the extension's pages share.
import { useEffect, useState } from 'react';
import { alter, keep, kept, type Kept } from './keep.ts';
const shown = new Set<(f: (k: Kept | null) => Kept | null) => void>();
/** Changes something and shows it at once, before the browser has written it down. */
export const change = (x: Partial<Kept>) => { for (const f of shown) f((k) => k && { ...k, ...x }); return keep(x); };
/** The same for tasks and habits, worked out from what is kept at that moment. */
export const rework = async (f: (k: Kept) => Partial<Kept>) => { const x = await alter(f); for (const g of shown) g((k) => k && { ...k, ...x }); };
/** What the extension keeps, always up to date, whoever changes it. */
export function useKept() { const [k, set] = useState<Kept | null>(null); useEffect(() => { const load = () => void kept().then(set); load(); shown.add(set); const f = (_: object, area: string) => { if (area === 'local') load(); }; chrome.storage.onChanged.addListener(f); return () => { shown.delete(set); chrome.storage.onChanged.removeListener(f); }; }, []); return k; }
/** A clock that ticks once a second while it is needed. */
export function useNow(on: boolean) { const [n, set] = useState(Date.now); useEffect(() => { if (!on) return; set(Date.now()); const t = setInterval(() => set(Date.now()), 500); return () => clearInterval(t); }, [on]); return n; }
