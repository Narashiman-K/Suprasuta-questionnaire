// What this browser remembers, in IndexedDB: settings, where files are, and where you were. Never passages, questions, answers, keys or passwords.
// It is a convenience copy. If the browser clears it or blocks it, nothing is lost, because the app keeps the real record.
const NAME = 'suprasuta-questionnaire';
let db: Promise<IDBDatabase | null> | null = null;
const open = () => (db ??= new Promise((ok) => { try { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } }));
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T | null> { const d = await open(); if (!d) return null; return new Promise((ok) => { try { const r = f(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok((r.result as T) ?? null); r.onerror = () => ok(null); } catch { ok(null); } }); }
/** Things that belong to this browser and to nobody's profile: the agreement, and in the web version where the learning is kept. */
export const device = { get: <T>(k: string) => run<T>('readonly', (s) => s.get('device:' + k)), set: (k: string, v: unknown) => run('readwrite', (s) => s.put(v, 'device:' + k)), drop: (k: string) => run('readwrite', (s) => s.delete('device:' + k)) };
let who = '';
export const setOwner = (id: string) => { who = id; };
const key = (k: string) => `${who}:${k}`;
export const recall = <T>(k: string) => run<T>('readonly', (s) => s.get(key(k)));
export const remember = (k: string, v: unknown) => run('readwrite', (s) => s.put(v, key(k)));
export const forget = (k: string) => run('readwrite', (s) => s.delete(key(k)));
export async function forgetAll() { const keys = (await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) ?? []; for (const k of keys) if (String(k).startsWith(who + ':') || k === 'theme') await run('readwrite', (s) => s.delete(k)); }
export async function everything() { const out: Record<string, unknown> = {}; for (const k of ['settings', 'files', 'session', 'focus']) { const v = await recall(k); if (v) out[k] = v; } return out; }
export const theme = { get: () => run<string>('readonly', (s) => s.get('theme')), set: (t: string) => run('readwrite', (s) => s.put(t, 'theme')) };
// A study session: which material and settings, and the IDs of questions already done. IDs are random labels and say nothing by themselves.
export type Session = { hash: string; title: string; difficulty: string; seen: string[]; answered: number; at: number };
let resume: Session | null = null;
export const carryOn = (s: Session) => { resume = s; location.hash = s.hash; };
// Reading must not change anything, because React may draw a screen more than once. The study screen clears it once it has started.
export const takeResume = (hash: string) => (resume?.hash === hash ? resume : null);
export const dropResume = () => { resume = null; };
