// Where the extension keeps things: words and settings in the browser's extension storage, sounds in its own database. Both stay on this computer; nothing is synced or sent.
import { HEART } from '../../shared/guidance.ts';
export type Prefs = { guideVoice: string; whisperVoice: string; affirmations: string[]; affirmationLists: { name: string; lines: string[] }[]; wish: string };
export type Remind = { every: number; from: number; to: number };
export type Kept = { prefs: Prefs; remind: Remind; agreed: boolean; last: number };
const FIRST: Kept = { prefs: { guideVoice: HEART, whisperVoice: '', affirmations: [], affirmationLists: [], wish: '' }, remind: { every: 0, from: 9, to: 18 }, agreed: false, last: 0 };
export async function kept(): Promise<Kept> { const x = await chrome.storage.local.get(null) as Partial<Kept>; return { ...FIRST, ...x, prefs: { ...FIRST.prefs, ...x.prefs }, remind: { ...FIRST.remind, ...x.remind } }; }
export const keep = (x: Partial<Kept>) => chrome.storage.local.set(x);

type Store = 'spoken' | 'sounds';
let base: Promise<IDBDatabase> | null = null;
const open = () => (base ??= new Promise((ok, no) => { const r = indexedDB.open('gaze', 1); r.onupgradeneeded = () => { r.result.createObjectStore('spoken'); r.result.createObjectStore('sounds'); }; r.onsuccess = () => ok(r.result); r.onerror = () => { base = null; no(r.error); }; }));
const run = async <T>(s: Store, write: boolean, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(s, write ? 'readwrite' : 'readonly'), r = f(t.objectStore(s)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error ?? new Error('It could not be kept.')); }); };
export const get = (s: Store, k: string) => run<Blob | undefined>(s, false, (o) => o.get(k)), put = (s: Store, k: string, b: Blob) => run(s, true, (o) => o.put(b, k)), drop = (s: Store, k: string) => run(s, true, (o) => o.delete(k)), names = async (s: Store) => (await run(s, false, (o) => o.getAllKeys())).map(String);
export const spokenKey = (voice: string, text: string) => `${voice}|${text}`;
