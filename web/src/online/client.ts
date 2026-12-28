// The page's side of the web version: it starts the worker, hands requests to it, and makes sure only one tab at a time has the learning open.
import { ONLINE, takeRoad } from '../lib.tsx';
import type { Home } from './worker.ts';
export type State = { kind: Home['kind']; where: string; at: number | null; busy: boolean; problem: string | null; changed: number; waiting: number };
let w: Worker | null = null, n = 0; const wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>(), hear = new Set<(s: State) => void>();
export const onState = (f: (s: State) => void) => { hear.add(f); return () => { hear.delete(f); }; };
export const tell = (s: State) => { for (const f of hear) f(s); };
export function ask<T = any>(job: string, data?: unknown): Promise<T> { return new Promise((ok, no) => { if (!w) return no(new Error('The app is not open in this tab.')); const id = ++n; wait.set(id, { ok, no }); w.postMessage({ id, job, data }); }); }
async function notice(title: string, body: string) { if (!('Notification' in globalThis) || Notification.permission !== 'granted') return; const o = { body, icon: '/icon-192.png', tag: title }; const r = await navigator.serviceWorker?.getRegistration().catch(() => undefined); if (r) await r.showNotification(title, o); else new Notification(title, o); }
function open() {
  w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data: m }) => { if (m.id) { const x = wait.get(m.id); wait.delete(m.id); if (m.error) x?.no(Object.assign(new Error(m.error), { kind: m.name })); else x?.ok(m.ok); } else if (m.type === 'sync') tell(m.data); else if (m.type === 'notice') void notice(m.data.title, m.data.body); };
  w.onerror = (e) => { for (const x of wait.values()) x.no(new Error(e.message || 'The app could not start in this browser.')); wait.clear(); };
}
const close = () => { w?.terminate(); w = null; for (const x of wait.values()) x.no(new Error('The app was opened in another tab.')); wait.clear(); };
/** Only one tab may hold the learning. `take` asks the other tab to save and let go. Returns false when another tab has it. */
export function claim(take: boolean, lost: () => void): Promise<boolean> {
  return new Promise((ok) => { const hold = (l: Lock | null) => { if (!l) { ok(false); return; } ok(true); return new Promise<void>(() => {}); }; navigator.locks.request('suprasuta-learning', take ? { steal: true } : { ifAvailable: true }, hold as any).catch(async () => { await Promise.race([ask('stop').catch(() => {}), new Promise((r) => setTimeout(r, 4500))]); close(); lost(); }); });
}
export const register = () => { if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {}); };
export async function begin(): Promise<{ home: Home['kind']; chosen: boolean }> {
  for (let i = 0; ; i++) { open(); try { const r = await ask('start', { version: __VERSION__ }); takeRoad(road); if (import.meta.env.VITE_TEST) (window as any).sqTest = road; addEventListener('pagehide', () => void ask('again').catch(() => {})); document.addEventListener('visibilitychange', () => { void ask('again').catch(() => {}); }); addEventListener('online', () => void ask('again').catch(() => {})); return r; } catch (e) { close(); if ((e as Error).message !== 'BUSY' || i > 24) throw e; await new Promise((r) => setTimeout(r, 400)); } } // another tab is still letting go
}
async function road(url: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {}; new Headers(init.headers).forEach((v, k) => { headers[k] = v; }); let body: any = init.body ?? undefined; if (body instanceof FormData) { const f = body.get('file') as File; body = { file: f }; headers['content-type'] = 'multipart/form-data'; } else if (body instanceof Blob) body = await body.arrayBuffer();
  const r = await ask<{ status: number; headers: Record<string, string>; body: BodyInit }>('call', { method: init.method ?? 'GET', url, headers, body }); return new Response([204, 304].includes(r.status) ? null : r.body, { status: r.status === 302 ? 200 : r.status, headers: r.headers });
}
export const canPick = () => ONLINE && 'showDirectoryPicker' in globalThis;
/** Everything a browser must be able to do for this app, or a plain sentence about what is missing. */
export async function missing(): Promise<string | null> {
  if (!isSecureContext) return 'This page must be opened with https.'; if (!navigator.locks || !navigator.storage?.getDirectory || typeof WebAssembly !== 'object') return 'This browser is too old for the app. Please update it, or use a current Chrome, Edge, Safari or Firefox.';
  try { await navigator.storage.getDirectory(); } catch { return 'This browser does not let the app keep anything, which is usual in a private window. Please open it in an ordinary window.'; } return null;
}
