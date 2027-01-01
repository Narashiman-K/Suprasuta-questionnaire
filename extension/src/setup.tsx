import './road.ts';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Act, go, say, Toast } from '../../web/src/lib.tsx';
import { Gaze } from '../../web/src/settle.tsx';
import '../../web/src/styles.css';
import { HOME, NAME } from '../about.ts';
import { pattern, siteOf } from './focus.ts';
import { kept, type Kept } from './keep.ts';
import { EVERY, EYES } from './remind.ts';
import { change, useKept } from './use.tsx';
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`, TABS = [['gaze', 'Gaze break'], ['reminders', 'Reminders'], ['focus', 'Focus']] as const;
const every = (n: number) => (n ? n < 60 ? `Every ${n} minutes` : n === 60 ? 'Every hour' : n === 90 ? 'Every hour and a half' : 'Every two hours' : 'Never');
/** Must be the first thing a click does, or the browser refuses to ask. */
const permit = async (origins: string[], why: string) => { if (!(await chrome.permissions.request({ origins }))) throw new Error(why); };

const USUAL = ['youtube.com', 'instagram.com', 'facebook.com', 'x.com', 'reddit.com', 'netflix.com'];
function Sites({ k }: { k: Kept }) {
  const [v, setV] = useState(''), b = k.block, [may, setMay] = useState<Record<string, boolean>>({}); useEffect(() => { void Promise.all(b.sites.map(async (s) => [s, await chrome.permissions.contains({ origins: [pattern(s)] })] as const)).then((x) => setMay(Object.fromEntries(x))); }, [b.sites]);
  const allow = async (s: string) => { await permit([pattern(s)], `Without that permission, ${s} cannot be closed.`); }, add = async (s: string | null) => { if (!s) throw new Error('That does not look like a website. Write it like this: example.com'); if (b.sites.includes(s)) throw new Error('That one is already on the list.'); await allow(s); const now = (await kept()).block; await change({ block: { ...now, sites: [...now.sites, s].slice(0, 50) } }); setV(''); };
  return <section className="card green stack"><h2>Sites that stay closed while the timer runs</h2><p>Choose the ones that pull you away. When you go there during a focus round, a quiet page appears instead. You can always open a site for five minutes if you really need it.</p><p className="faint">For each site the browser asks you once. The extension uses this only to close the site. It does not read what is on it.</p>
    {b.sites.length > 0 && <><label className="check"><input type="checkbox" checked={b.on} onChange={(e) => void change({ block: { ...b, on: e.target.checked } }).catch(say)} />Close them during the timer</label><ul className="list">{b.sites.map((s) => <li key={s} className="row between"><span className="grow name">{s}{may[s] === false && <span className="faint"> not allowed yet</span>}</span>{may[s] === false && <button className="btn small" onClick={() => void allow(s).then(() => change({ block: { ...b } })).then(() => setMay({ ...may, [s]: true })).catch(say)}>Allow</button>}<Act className="small" aria-label={`Remove ${s}`} run={async () => { await change({ block: { ...b, sites: b.sites.filter((x) => x !== s) } }); await chrome.permissions.remove({ origins: [pattern(s)] }).catch(() => {}); }}>Remove</Act></li>)}</ul></>}
    <form className="row" onSubmit={(e) => { e.preventDefault(); void add(siteOf(v)).catch(say); }}><label className="grow">Add a site<input maxLength={200} placeholder="example.com" value={v} onChange={(e) => setV(e.target.value)} /></label><button className="btn main" style={{ alignSelf: 'end' }}>Add</button></form><div className="row" role="group" aria-label="Common ones">{USUAL.filter((s) => !b.sites.includes(s)).map((s) => <button key={s} className="btn small" onClick={() => void add(s).catch(say)}>+ {s}</button>)}</div></section>;
}
function Reminders({ k }: { k: Kept }) {
  const r = k.remind, set = (x: Partial<typeof r>) => void change({ remind: { ...r, ...x } }).catch(say);
  return <section className="card teal stack"><h2>Remind me</h2><div className="grid"><label>Of a gaze break<select value={r.every} onChange={(e) => set({ every: +e.target.value })}>{EVERY.map((x) => <option key={x} value={x}>{every(x)}</option>)}</select></label><label>To look far away for 20 seconds<select value={r.eyes} onChange={(e) => set({ eyes: +e.target.value })}>{EYES.map((x) => <option key={x} value={x}>{every(x)}</option>)}</select></label>{(r.every > 0 || r.eyes > 0) && <><label>From<select value={r.from} onChange={(e) => set({ from: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label><label>Until<select value={r.to} onChange={(e) => set({ to: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label></>}</div><p className="faint">{r.every || r.eyes ? 'Breaks are counted from your last finished one. Reminders come only while the browser runs, and never during the focus timer. If nothing appears, look at the notification settings of your computer.' : 'You can always start a break from the button in the toolbar.'}</p></section>;
}
function GazeTab({ k }: { k: Kept }) {
  const [n, setN] = useState(0);
  if (!k.agreed) return <section className="card gold stack"><h2>Before the first time</h2><p><strong>Please do not use the gaze break</strong> if you have epilepsy or patterns make you unwell, if you have had psychosis or often feel cut off from reality, or while you are driving or looking after someone. It does not flash, and you can stop at any moment with Esc.</p><p>The gaze break and the calm exercises are ways to rest. They are not a treatment, and they do not replace a doctor.</p><div><button className="btn main" onClick={() => void change({ agreed: true }).catch(say)}>I have read this</button></div></section>;
  return <Gaze key={n} done={(_, d) => { if (!d.early) void change({ last: Date.now() }); say(d.say); setN((x) => x + 1); }} />;
}
function Setup() {
  const k = useKept(), at = () => location.hash.slice(1), [tab, setTab] = useState(at); useEffect(() => { const f = () => setTab(at()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); if (!k) return null; const now = TABS.some(([x]) => x === tab) ? tab : 'gaze';
  return <div className="shell bare"><main className="study stack"><header className="row"><span className="mark">ॐ</span><div className="grow"><h1>{NAME}</h1><p className="soft">Small breaks, focused time, tasks, habits and puzzles. One click away.</p></div></header><div className="seg" role="tablist" aria-label="Settings">{TABS.map(([x, n]) => <button key={x} role="tab" aria-selected={now === x} onClick={() => go(x)}>{n}</button>)}</div>
    {now === 'focus' ? <Sites k={k} /> : now === 'reminders' ? <Reminders k={k} /> : <GazeTab k={k} />}
    <p className="faint">Everything stays in this browser on this computer. Nothing is sent anywhere. If you remove the extension, it is gone. <a href="privacy.html" target="_blank">Privacy</a> · <a href={HOME} target="_blank" rel="noreferrer">Suprasuta</a> · Free for personal use · Version {chrome.runtime.getManifest().version_name}</p></main><Toast /></div>;
}
createRoot(document.getElementById('root')!).render(<Setup />);
