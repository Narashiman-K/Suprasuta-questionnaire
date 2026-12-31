// The app's side of the browser extension: lets a browser in, answers it while the website is open, and hands the affirmations over when asked to.
import { useEffect, useState } from 'react';
import { EXTENSIONS, NAME, opens, type Handed } from '../../shared/companion.ts';
import { english, recording } from '../../shared/guidance.ts';
import { Act, api, ONLINE, say, send, useData } from './lib.tsx';
const runtime = () => (globalThis as any).chrome?.runtime as { sendMessage?: (id: string, m: unknown, f: (r: any) => void) => void; lastError?: unknown } | undefined;
const post = (id: string, m: Handed): Promise<any> => new Promise((ok) => { const r = runtime(); if (!r?.sendMessage) return ok(null); const t = setTimeout(() => ok(null), 8000); try { r.sendMessage(id, m, (x) => { void r.lastError; clearTimeout(t); ok(x ?? null); }); } catch { clearTimeout(t); ok(null); } });
const base64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
type Mine = { affirmations: string[]; affirmationLists: { name: string; lines: string[] }[]; wish: string; guideVoice: string; whisperVoice: string };
/** Shows nothing unless the extension is installed in this browser. Words go only on a click, and only from this browser to its own extension. */
export function ToExtension({ mine, voice }: { mine: Mine; voice: boolean }) {
  const [id, setId] = useState(''), [at, setAt] = useState(''); useEffect(() => { let on = true; void (async () => { for (const x of EXTENSIONS) if ((await post(x, { type: 'hello' }))?.ok && on) return setId(x); })(); return () => { on = false; }; }, []);
  if (!id) return null; const count = mine.affirmations.length + mine.affirmationLists.length + Number(!!mine.wish);
  const go = async () => {
    const { affirmations, affirmationLists, wish, guideVoice, whisperVoice } = mine; if (!(await post(id, { type: 'words', affirmations, affirmationLists, wish, guideVoice, whisperVoice }))?.ok) throw new Error('The extension did not take them. Please open it once, then try again.');
    let told = 0, silent = 0; const soft = whisperVoice || guideVoice, want = [...(wish ? [[guideVoice, wish]] : []), ...[...new Set([...affirmations, ...affirmationLists.flatMap((l) => l.lines)])].map((t) => [soft, t])].filter(([v, t]) => !v.startsWith('device:') && english(t) && !recording(t, v)).slice(0, 80);
    if (voice) for (const [i, [v, t]] of want.entries()) { setAt(`Speaking your words for the extension: ${i + 1} of ${want.length}`); const r = await send('/api/speech', { method: 'POST', headers: { 'x-suprasuta': '1', 'content-type': 'application/json' }, body: JSON.stringify({ voice: v, text: t }) }).catch(() => null); if (!r?.ok) { silent++; continue; } const kind = (r.headers.get('content-type') ?? 'audio/wav').split(';')[0]; (await post(id, { type: 'voice', voice: v, text: t, kind, data: base64(new Uint8Array(await r.arrayBuffer())) }))?.ok ? told++ : silent++; }
    setAt(''); say(voice && !silent ? 'Sent. The extension now has your words, in your chosen voice.' : told ? `Sent. ${silent} of your lines will be spoken by a voice of this computer.` : want.length ? 'Sent. The extension speaks your own words with a voice of this computer.' : 'Sent. The extension now has your words.');
  };
  return <div className="note green stack" style={{ gap: '.5rem' }}><p><strong>{NAME} is installed in this browser.</strong> Send it your affirmations, your lists and your sentence, so you do not have to type them again.{!voice && ' Fetch the voice first if the extension should speak them in the voice you chose.'}</p><div className="row"><Act className="small main" disabled={!count} slow={at || 'Sending…'} run={go}>Send to the extension</Act>{at && <span className="faint" role="status">{at}</span>}</div></div>;
}

/** While the website is open and somebody is signed in, the extension may ask it the few things that shared/companion.ts lists. Only an extension the person allowed on this website can reach it. */
export function useBridge(profile: string | undefined) {
  useEffect(() => {
    if (!ONLINE || !profile) return; const w = window as any;
    w.suprasutaCompanion = async (method: string, url: string, body: unknown) => { if (typeof method !== 'string' || typeof url !== 'string' || !opens(method, url)) return { status: 403, body: { error: 'Request refused.' } }; const r = await send(url, { method, headers: { 'x-suprasuta': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
    for (const x of EXTENSIONS) void post(x, { type: 'here' }); return () => { delete w.suprasutaCompanion; };
  }, [profile]);
}
/** In Settings: a code that lets the extension in, and the way to take it back. */
export function ExtensionCard() {
  const l = useData<{ links: number; found: boolean }>(ONLINE ? null : '/companion/links', 4000), [c, setC] = useState<{ code: string; until: number } | null>(null), n = l.data?.links ?? 0, [had, setHad] = useState(0), over = !!c && c.until < Date.now();
  useEffect(() => { if (c && n > had) { setC(null); say('The browser is connected.'); } }, [n, had, c]);
  return <section className="card teal stack" id="extension"><h2>Browser extension</h2><p>{NAME} puts a focus timer, calm breaks, your tasks and your revision one click away in Edge, Chrome or Brave, and saves web pages to your library.</p>
    {ONLINE ? <p className="soft">Open the extension's settings, choose Connect, and press “Connect the website”. It works while this page is open in a tab.</p> : l.data?.found === false ? <p className="note">Another program is using this app's usual address, so the extension cannot find it. Close that program, quit the app and start it again.</p> : <>{c && !over ? <div className="note stack" style={{ gap: '.4rem' }}><p>Type this code in the extension, under Connect. It works once, for five minutes.</p><p className="big" aria-label={`Code ${c.code.split('').join(' ')}`} style={{ letterSpacing: '.18em' }}>{c.code.slice(0, 3)} {c.code.slice(3)}</p></div> : <div><Act className="main" run={async () => { setHad(n); setC(await api('/companion/code', {})); }}>Show a code</Act></div>}
      {n > 0 && <div className="row between"><p className="soft">{n === 1 ? 'One browser is connected.' : `${n} browsers are connected.`} It can see today's tasks and habits and the questions that are due, add to them, and save pages. It never sees your AI keys, your files or your settings.</p><Act className="small" run={async () => { await api('/companion/end', {}); await l.load(); say('Disconnected.'); }}>Disconnect {n === 1 ? 'it' : 'them'}</Act></div>}</>}</section>;
}
