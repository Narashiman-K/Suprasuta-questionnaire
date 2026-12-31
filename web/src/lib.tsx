import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
/** True in the web version, where the app's own server runs inside the browser (web/src/online). */
export const ONLINE = __ONLINE__;
/** True in the browser extension, which uses the gaze screens only (extension/). */
export const EXTENSION = __EXTENSION__;
type Send = (url: string, init?: RequestInit) => Promise<Response>;
let road: Send = (url, init) => fetch(url, init);
export const takeRoad = (f: Send) => { road = f; };
export const send: Send = (url, init) => road(url, init);
/** An address a picture or a sound can use. In the web version there is no server to ask, so the file is handed over as a whole. */
export async function fileUrl(url: string): Promise<string> { if (!ONLINE) return url; const r = await send(url); if (!r.ok) throw new ApiError((await r.json().catch(() => ({}))).error ?? 'That file could not be opened.', r.status); return URL.createObjectURL(await r.blob()); }
export function Pic({ src, ...p }: { src: string; alt: string; style?: CSSProperties }) { const [u, set] = useState(ONLINE ? '' : src); useEffect(() => { if (!ONLINE) { set(src); return; } let x = '', on = true; void fileUrl(src).then((y) => { x = y; if (on) set(y); else URL.revokeObjectURL(y); }).catch(say); return () => { on = false; if (x) URL.revokeObjectURL(x); }; }, [src]); return u ? <img src={u} {...p} /> : null; }
/** A link that saves a file. */
export function Get({ href, children, className = 'btn', label }: { href: string; children: ReactNode; className?: string; label?: string }) {
  if (!ONLINE) return <a className={className} href={href} aria-label={label} download>{children}</a>;
  return <Act aria-label={label} className={className.replace(/^btn ?/, '')} run={async () => { const r = await send(href); if (!r.ok) throw new ApiError((await r.json().catch(() => ({}))).error ?? 'That file could not be opened.', r.status); const d = r.headers.get('content-disposition') ?? '', m = /filename\*=UTF-8''([^;]+)/.exec(d)?.[1], n = m ? decodeURIComponent(m) : (/filename="([^"]+)"/.exec(d)?.[1] ?? 'file'), a = document.createElement('a'), u = URL.createObjectURL(await r.blob()); a.href = u; a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60_000); }}>{children}</Act>;
}
/** What an administrator left switched on for this person. The server refuses the rest anyway; here it is only hidden. */
let allowed: Record<string, boolean> = {};
export const setAllowed = (f: Record<string, boolean>) => { allowed = f; };
export const can = (feature: string) => allowed[feature] !== false;
export const If = ({ f, children }: { f: string; children: ReactNode }) => (can(f) ? <>{children}</> : null);
export async function api<T = any>(url: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', extra: Record<string, string> = {}): Promise<T> {
  let r: Response;
  try { r = await send('/api' + url, { method, headers: { 'x-suprasuta': '1', ...extra, ...(body !== undefined && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) }); }
  catch { throw new ApiError('The app is not answering. Check that its window is still open.', 0); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !/^\/(login|session|admin)/.test(url)) location.reload();
  if (!r.ok) throw new ApiError(j.error ?? 'Something went wrong.', r.status);
  return j;
}
let tell: (m: string) => void = () => {};
export const say = (m: unknown) => tell(m instanceof Error ? m.message : String(m));
export function Toast() {
  const [m, set] = useState(''); const t = useRef(0);
  tell = (x) => { set(x); clearTimeout(t.current); t.current = window.setTimeout(() => set(''), 7000); };
  return <div role="status" aria-live="polite">{m && <div className="toast">{m}</div>}</div>;
}
/** A small question inside the page. The browser's own prompt and confirm boxes do not work properly in a Windows app. */
function box(words: string, now: string | null, yes: string): Promise<string | null> {
  return new Promise((done) => {
    const d = document.createElement('dialog'), f = document.createElement('form'), p = document.createElement(now === null ? 'p' : 'label'), i = document.createElement('input'), row = document.createElement('div'), no = document.createElement('button'), ok = document.createElement('button'), was = document.activeElement as HTMLElement | null;
    d.className = 'asker card'; f.method = 'dialog'; f.className = 'stack'; row.className = 'row'; row.style.justifyContent = 'flex-end'; p.textContent = words; p.id = 'asker-words'; d.setAttribute('aria-labelledby', p.id);
    if (now !== null) { i.value = now; i.maxLength = 120; i.required = true; p.append(i); }
    no.type = 'button'; no.className = 'btn'; no.textContent = 'Cancel'; no.onclick = () => d.close(); ok.className = 'btn main'; ok.textContent = yes; ok.value = 'yes';
    row.append(no, ok); f.append(p, row); d.append(f); document.body.append(d);
    d.onclose = () => { const v = d.returnValue === 'yes'; d.remove(); if (was?.isConnected) was.focus(); done(v ? (now === null ? '' : i.value) : null); };
    d.showModal(); if (now !== null) i.select(); else no.focus();
  });
}
/** Hands something to whatever the device shares with: a message, a mail, another app. Where there is no such thing, words are copied and a file is saved. */
export async function share(x: { title: string; text?: string; file?: File }): Promise<string> {
  const d: ShareData = { title: x.title, ...(x.text ? { text: x.text } : {}), ...(x.file ? { files: [x.file] } : {}) }; if (navigator.canShare?.(d)) try { await navigator.share(d); return ''; } catch (e) { if ((e as Error).name === 'AbortError') return ''; }
  if (x.file) { const a = document.createElement('a'), u = URL.createObjectURL(x.file); a.href = u; a.download = x.file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60_000); return 'Saved to your downloads. Attach it to a message or a mail.'; }
  await navigator.clipboard.writeText(x.text ?? x.title); return 'Copied. Paste it into a message or a mail.';
}
export const askFor = (words: string, now: string) => box(words, now, 'Save');
export const sure = async (words: string, yes = 'Yes') => (await box(words, null, yes)) !== null;
export function useData<T = any>(url: string | null, every = 0) {
  const [data, set] = useState<T | null>(null), [error, setError] = useState('');
  const load = useCallback(async () => { if (url) try { set(await api<T>(url)); setError(''); } catch (e) { setError((e as Error).message); } }, [url]);
  useEffect(() => { set(null); void load(); }, [load]);
  useEffect(() => { if (!every) return; const t = setInterval(() => document.hidden || void load(), every); return () => clearInterval(t); }, [load, every]);
  return { data, error, load };
}
export function Act({ run, children, className = '', slow, ...p }: { run: () => Promise<unknown>; children: ReactNode; className?: string; disabled?: boolean; title?: string; slow?: string; 'aria-label'?: string }) {
  const [busy, set] = useState(false), [long, setLong] = useState(false);
  useEffect(() => { if (!busy) { setLong(false); return; } const t = setTimeout(() => setLong(true), 8000); return () => clearTimeout(t); }, [busy]);
  return <button type="button" {...p} className={`btn ${className}`} disabled={busy || p.disabled} aria-busy={busy} onClick={async () => { set(true); try { await run(); } catch (e) { say(e); } finally { set(false); } }}>{busy ? (long && slow ? slow : 'Working…') : children}</button>;
}
export const go = (h: string) => { location.hash = h; };
export const Loading = ({ error }: { error?: string }) => error ? <p className="note red" role="alert">{error}</p> : <p className="row soft"><span className="spin" /> Loading…</p>;
export const STATE: Record<string, { name: string; c: string; fill?: string }> = {
  none: { name: 'Not processed', c: 'var(--line-strong)', fill: '0%' }, processing: { name: 'Being processed', c: 'var(--accent)', fill: '15%' }, nothing: { name: 'Nothing to assess', c: 'var(--ink-faint)', fill: '14%' }, unreadable: { name: 'Picture or scan, cannot read', c: 'var(--ink)', fill: '40%' },
  mapped: { name: 'Mapped, no questions yet', c: '#5b8fd0', fill: '18%' }, questions: { name: 'Questions ready, not attempted', c: '#5b8fd0', fill: '55%' }, partial: { name: 'Partly understood', c: '#d99a2b' }, understood: { name: 'Understood', c: '#1f9a96' }, mastered: { name: 'Retained', c: 'var(--good)', fill: '80%' }, revise: { name: 'Needs revision', c: 'var(--bad)' },
  unattempted: { name: 'Not attempted', c: 'var(--ink-faint)' }, learning: { name: 'Developing', c: '#d99a2b' },
};
export const StateChip = ({ m }: { m: any }) => <span className="chip" style={{ '--c': STATE[m.state].c } as any} title={m.why}>{m.label}</span>;
export const LEVEL = ['', 'Recall', 'Meaning', 'Explain', 'Apply', 'Analyse', 'Question', 'Teach', 'Scenario'];
export const DIFF: [string, string, string][] = [['beginner', 'Beginner', 'Facts and meanings'], ['intermediate', 'Intermediate', 'Explaining and applying'], ['advanced', 'Advanced', 'Reasoning, assumptions and scenarios'], ['adaptive', 'Adaptive', 'Follows what you have shown so far'], ['examination', 'Comprehensive examination', 'Every level for every concept, no hints, results at the end']];
export const when = (iso: string | null) => { if (!iso) return ''; const d = Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000); return d <= 0 ? 'now' : d === 1 ? 'tomorrow' : d < 60 ? `in ${d} days` : `on ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`; };
export function Measures({ s }: { s: any }) {
  const { coverage: c, performance: p, mastery: m } = s, pc = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0), shown = m.understands + m.applies;
  return <div className="grid">
    <section className="card blue"><h2>Coverage</h2><div className="big">{c.attempted} of {c.concepts}</div><p className="soft">mapped concepts attempted</p><div className="bar" role="img" aria-label={`${pc(c.attempted, c.concepts)}% attempted`}><i style={{ width: pc(c.attempted, c.concepts) + '%', '--c': '#5b8fd0' } as any} /></div><p className="faint" style={{ marginTop: '.5rem' }}>{c.pagesProcessed.toLocaleString('en-GB')} of {c.pages.toLocaleString('en-GB')} pages processed</p></section>
    <section className="card gold"><h2>Performance</h2><div className="big">{p.average === null ? 'No marks yet' : p.average + '%'}</div><p className="soft">{p.average === null ? 'Answer a question to begin' : `average over ${p.answers} answer${p.answers === 1 ? '' : 's'}`}</p>{p.sureAnswers > 0 && <p className="faint">When you felt sure, you were right {p.sureAndRight} of {p.sureAnswers} times</p>}</section>
    <section className="card green"><h2>Mastery</h2><div className="big">{m.retained} retained</div><p className="soft">{shown} understood or applied, out of {c.concepts}</p><div className="bar" role="img" aria-label={`${m.retained} retained, ${shown} understood`}><i style={{ width: pc(m.retained, c.concepts) + '%', '--c': 'var(--good)' } as any} /><i style={{ width: pc(m.understood, c.concepts) + '%', '--c': '#1f9a96' } as any} /></div><p className="faint" style={{ marginTop: '.5rem' }}>Retained means shown again at least 7 days later</p></section>
  </div>;
}
export function Jobs({ jobs, reload }: { jobs: any[]; reload: () => void }) {
  if (!jobs.length) return null;
  return <ul className="list" aria-label="Background work">{jobs.map((j) => { const act = (a: string) => async () => { await api(`/jobs/${j.id}/${a}`, {}); reload(); };
    const what = j.type === 'scan' ? 'Reading the document' : j.type === 'process' ? `Pages ${j.from} to ${j.to}` : 'Writing questions';
    return <li key={j.id}><div className="row between"><span className="row grow">{j.state === 'running' && <span className="spin" />}<span><span className="name">{what}</span> <span className="faint">{{ queued: 'waiting its turn', running: '', waiting: 'paused until an AI is available', paused: 'paused', failed: 'stopped' }[j.state as string]} {j.total ? `${j.done} of ${j.total}` : ''}</span></span></span>
      <span className="row">{['running', 'queued'].includes(j.state) && j.type !== 'scan' && <Act className="small" run={act('pause')}>Pause</Act>}{j.state === 'paused' && <Act className="small" run={act('resume')}>Resume</Act>}{['waiting', 'failed'].includes(j.state) && <Act className="small" run={act('retry')}>Try now</Act>}{j.type !== 'scan' && <Act className="small" run={act('cancel')}>Cancel</Act>}</span></div>
      {j.total > 0 && <div className="bar" style={{ marginTop: '.45rem' }} role="progressbar" aria-valuenow={j.done} aria-valuemax={j.total} aria-label={what}><i style={{ width: (100 * j.done) / j.total + '%' }} /></div>}{j.message && <p className="faint" style={{ marginTop: '.35rem' }}>{j.message}{j.state === 'waiting' && j.retry_at > Date.now() ? ` Will try again at ${new Date(j.retry_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.` : ''}</p>}</li>; })}</ul>;
}
