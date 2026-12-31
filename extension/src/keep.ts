// Where the extension keeps things: words and settings in the browser's extension storage, sounds and saved pages in its own database. All of it stays on this computer.
import type { News } from '../../shared/companion.ts';
import { HEART } from '../../shared/guidance.ts';
export type Prefs = { guideVoice: string; whisperVoice: string; affirmations: string[]; affirmationLists: { name: string; lines: string[] }[]; wish: string };
export type Remind = { every: number; from: number; to: number; /** Minutes between short rests for the eyes, 0 for none. */ eyes: number };
export type Focus = { start: number; end: number; minutes: number };
export type Kept = {
  prefs: Prefs; remind: Remind; agreed: boolean; last: number; focus: Focus | null; done: { at: number; minutes: number }[]; block: { on: boolean; sites: string[] }; /** A site that is open for a few minutes although the timer runs. */ pass: { site: string; until: number } | null;
  /** How the app is reached. `token` is this browser's pass for the Windows app. */ link: { token: string; site: boolean }; news: News | null; newsAt: number; /** How questions are made from saved pages. */ mode: 'private' | 'builtin' | 'cloud'; drills: Record<string, { score: number; level: number | null }[]>;
};
const FIRST: Kept = { prefs: { guideVoice: HEART, whisperVoice: '', affirmations: [], affirmationLists: [], wish: '' }, remind: { every: 0, from: 9, to: 18, eyes: 0 }, agreed: false, last: 0, focus: null, done: [], block: { on: true, sites: [] }, pass: null, link: { token: '', site: false }, news: null, newsAt: 0, mode: 'private', drills: {} };
export async function kept(): Promise<Kept> { const x = await chrome.storage.local.get(null) as Partial<Kept>; return { ...FIRST, ...x, prefs: { ...FIRST.prefs, ...x.prefs }, remind: { ...FIRST.remind, ...x.remind }, link: { ...FIRST.link, ...x.link } }; }
export const keep = (x: Partial<Kept>) => chrome.storage.local.set(x);

type Store = 'spoken' | 'sounds' | 'waiting';
let base: Promise<IDBDatabase> | null = null;
const open = () => (base ??= new Promise((ok, no) => { const r = indexedDB.open('gaze', 2); r.onupgradeneeded = () => { for (const s of ['spoken', 'sounds', 'waiting']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }; r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); }; r.onerror = () => { base = null; no(r.error); }; }));
const run = async <T>(s: Store, write: boolean, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(s, write ? 'readwrite' : 'readonly'), r = f(t.objectStore(s)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error ?? new Error('It could not be kept.')); }); };
export const get = <T = Blob>(s: Store, k: string) => run<T | undefined>(s, false, (o) => o.get(k)), put = (s: Store, k: string, b: unknown) => run(s, true, (o) => o.put(b, k)), drop = (s: Store, k: string) => run(s, true, (o) => o.delete(k)), names = async (s: Store) => (await run(s, false, (o) => o.getAllKeys())).map(String);
export const spokenKey = (voice: string, text: string) => `${voice}|${text}`;
