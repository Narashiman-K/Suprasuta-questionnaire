// Small things the extension's pages share.
import { useCallback, useEffect, useState } from 'react';
import { say } from '../../web/src/lib.tsx';
import { keep, kept, type Kept } from './keep.ts';
import { flush, linked, refresh, waiting, type Waiting } from './link.ts';
const shown = new Set<(f: (k: Kept | null) => Kept | null) => void>();
/** Changes something and shows it at once, before the browser has written it down. */
export const change = (x: Partial<Kept>) => { for (const f of shown) f((k) => k && { ...k, ...x }); return keep(x); };
/** What the extension keeps, always up to date, whoever changes it. */
export function useKept() { const [k, set] = useState<Kept | null>(null); useEffect(() => { const load = () => void kept().then(set); load(); shown.add(set); const f = (_: object, area: string) => { if (area === 'local') load(); }; chrome.storage.onChanged.addListener(f); return () => { shown.delete(set); chrome.storage.onChanged.removeListener(f); }; }, []); return k; }
/** A clock that ticks once a second while it is needed. */
export function useNow(on: boolean) { const [n, set] = useState(Date.now); useEffect(() => { if (!on) return; set(Date.now()); const t = setInterval(() => set(Date.now()), 500); return () => clearInterval(t); }, [on]); return n; }
export type At = 'none' | 'asking' | 'there' | 'away';
/** Asks the app for its news once, and sends what was waiting. */
export function useApp() {
  const [at, setAt] = useState<At>('asking'), [wait, setWait] = useState<Waiting[]>([]), look = useCallback(async () => { if (!(await linked())) { setAt('none'); setWait(await waiting()); return; } setAt((x) => (x === 'there' ? x : 'asking')); await refresh().then(async () => { await flush(); setAt('there'); }, async () => setAt((await linked()) ? 'away' : 'none')); setWait(await waiting()); }, []);
  useEffect(() => { void look().catch(say); }, [look]); return { at, wait, look };
}
