// The two ways to the app: the Windows app on this computer, with a pass, and the website when it is open in a tab. If neither answers, things wait here.
import type { News } from '../../shared/companion.ts';
import { drop, get, keep, kept, names, put } from './keep.ts';
/** Neither the Windows app nor the website is open. */
export class Away extends Error { constructor() { super('The app is not open just now.'); } }
/** The app answered, and said no. */
export class Refused extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
const APP = __TEST_APP__;
export const APP_ORIGIN = `${APP}/*`, SITE_ORIGIN = `${__TEST_SITE__}/*`;
type Answer = { status: number; body: any };
const allowed = (o: string) => chrome.permissions.contains({ origins: [o] }), late = (ms: number) => new Promise<null>((ok) => setTimeout(() => ok(null), ms));
export async function viaApp(token: string, method: string, url: string, body?: unknown, ms = 4000): Promise<Answer | null> {
  if (!(await allowed(APP_ORIGIN))) return null;
  try { const r = await fetch(APP + url, { method, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(ms), headers: { 'x-suprasuta': '1', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; } catch { return null; }
}
/** Runs inside the website's own page and asks the app that is open there. */
const there = async (method: string, url: string, body: unknown) => { const f = (globalThis as any).suprasutaCompanion; return f ? await f(method, url, body) : null; };
async function viaSite(method: string, url: string, body?: unknown, ms = 4000): Promise<Answer | null> {
  if (!(await allowed(SITE_ORIGIN))) return null;
  for (const t of await chrome.tabs.query({ url: SITE_ORIGIN })) { if (!t.id || t.discarded) continue; const r = await Promise.race([chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: there, args: [method, url, (body ?? null) as any] }).then((x) => x[0]?.result as Answer | null, () => null), late(ms)]); if (r) return r; }
  return null;
}
export async function ask<T = any>(method: string, url: string, body?: unknown, ms?: number): Promise<T> {
  const { link } = await kept(); let r = link.token ? await viaApp(link.token, method, url, body, ms) : null, lost = '';
  if (r?.status === 401) { lost = String(r.body.error ?? ''); await keep({ link: { ...(await kept()).link, token: '' }, ...(link.site ? {} : { news: null }) }); r = null; } // the app closed the door, or this was another learning folder
  if (!r && link.site) r = await viaSite(method, url, body, ms); if (!r) { if (lost) throw new Refused(lost, 401); throw new Away(); }
  if (r.status >= 300) throw new Refused(String(r.body?.error ?? 'That did not work.'), r.status); return r.body as T;
}
export async function refresh(): Promise<News> { const news = await ask<News>('GET', '/api/companion'); await keep({ news, newsAt: Date.now() }); return news; }
export const linked = async () => { const { link } = await kept(); return !!link.token || link.site; };

// ---- what waits until the app is open
export type Later = { kind: 'page'; title: string; text: string } | { kind: 'task'; title: string } | { kind: 'done'; id: string; done: boolean } | { kind: 'habit'; id: string; day: string; done: boolean };
export type Waiting = { key: string; at: number; what: Later; why?: string };
export const waiting = async (): Promise<Waiting[]> => { const o: Waiting[] = []; for (const key of (await names('waiting')).sort()) { const x = await get<Omit<Waiting, 'key'>>('waiting', key); if (x) o.push({ key, ...x }); } return o; };
const deliver = async (w: Later) => w.kind === 'page' ? ask<{ note?: string }>('POST', '/api/companion/page', { title: w.title, text: w.text, mode: (await kept()).mode }, 30_000) : w.kind === 'task' ? ask('POST', '/api/tasks', { title: w.title, myDay: true }) : w.kind === 'done' ? ask('PATCH', `/api/tasks/${w.id}`, { done: w.done }) : ask('POST', `/api/habits/${w.id}/day`, { day: w.day, done: w.done });
/** Sends what waits, oldest first, one sender at a time. Something the app refuses stays here with the reason, and does not hold up the rest. */
export const flush = () => navigator.locks.request('waiting', async () => {
  let sent = 0, note = ''; for (const w of await waiting()) { try { note = (await deliver(w.what))?.note ?? ''; await drop('waiting', w.key); sent++; } catch (e) { if (!(e instanceof Refused)) break; if (e.status === 401) break; if (e.status === 404 && (w.what.kind === 'done' || w.what.kind === 'habit')) { await drop('waiting', w.key); continue; } await put('waiting', w.key, { at: w.at, what: w.what, why: e.message }); } }
  if (sent) await refresh().catch(() => {}); return { sent, note };
});
const MOST = 200; let n = 0;
/** Keeps it first and sends it then, so nothing is lost when the app closes in between. Says whether it has arrived. */
export async function hand(what: Later): Promise<{ there: boolean; note: string; why: string }> {
  if ((await names('waiting')).length >= MOST) throw new Error(`${MOST} things are waiting already. Please open the app so they can be taken over.`);
  const key = `${Date.now()}-${String(n++).padStart(3, '0')}-${crypto.randomUUID().slice(0, 8)}`; await put('waiting', key, { at: Date.now(), what }); const { note } = await flush(), left = await get<{ why?: string }>('waiting', key); return { there: !left, note, why: left?.why ?? '' };
}
