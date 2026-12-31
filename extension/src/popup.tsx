import './road.ts';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Act, say, Toast } from '../../web/src/lib.tsx';
import { pictureNow, saved, still, store, Picture } from '../../web/src/settle.tsx';
import '../../web/src/styles.css';
import { begin, left, more, running, stop, TIMES, today } from './focus.ts';
import type { Kept } from './keep.ts';
import { hand, type Later } from './link.ts';
import { openBreak, openPlay, openSetup } from './open.ts';
import { EVERY } from './remind.ts';
import { save } from './save.ts';
import { change, useApp, useKept, useNow, type At } from './use.tsx';

const leave = (f: () => Promise<unknown>) => () => void f().then(() => window.close()).catch(say), TABS = [['rest', 'Rest'], ['focus', 'Focus'], ['learn', 'Learn'], ['today', 'Today']] as const;
type Tab = (typeof TABS)[number][0]; type App = ReturnType<typeof useApp>;
function Rest({ k }: { k: Kept }) {
  const [min, setMin] = useState(Number(saved('gaze minutes', '3'))), n = k.prefs.affirmations.length;
  return <><div className="row"><div className="popart"><Picture id={pictureNow()} moving={!still()} /></div><div className="grow"><h2>Gaze break</h2><p className="faint">{n ? `With your ${n === 1 ? 'affirmation' : `${n} affirmations`}` : 'Rest your eyes for a moment'}</p></div></div>
    <div className="seg" role="group" aria-label="How long">{[3, 5, 10].map((m) => <button key={m} type="button" aria-pressed={min === m} onClick={() => { store('gaze minutes', String(m)); setMin(m); }}>{m} min</button>)}</div><button className="btn main" onClick={leave(openBreak)}>Begin</button>
    <div className="pick" role="group" aria-label="Other ways to rest">{([['pause', 'Short pause', '3 min'], ['scan', 'Body scan', '5 min'], ['settle', '5-4-3-2-1', '2 min']] as const).map(([id, name, t]) => <button key={id} type="button" onClick={leave(() => openBreak(id))}><span>{name}</span><span className="faint">{t}</span></button>)}<button type="button" onClick={leave(() => openPlay('puzzles'))}><span>A quick puzzle</span><span className="faint">1 to 3 min</span></button></div>
    <label className="inline">Remind me<select value={k.remind.every} onChange={(e) => void change({ remind: { ...k.remind, every: +e.target.value } }).catch(say)}>{EVERY.map((x) => <option key={x} value={x}>{x ? `every ${x} minutes` : 'never'}</option>)}</select></label></>;
}
function Focus({ k }: { k: Kept }) {
  const on = running(k), now = useNow(on), [min, setMin] = useState(Number(saved('focus minutes', '25'))), did = today(k.done), sites = k.block.sites.length, closing = sites > 0 && k.block.on;
  if (on && k.focus!.end > now) return <><h2>Focus</h2><p className="bigtime" role="timer" aria-label="Time left">{left(k.focus!.end - now)}</p><div className="bar thin" aria-hidden="true"><i style={{ width: `${Math.min(100, (100 * (now - k.focus!.start)) / (k.focus!.end - k.focus!.start))}%` }} /></div><p className="faint">{closing ? `${sites} ${sites === 1 ? 'site is' : 'sites are'} closed. ` : ''}Reminders wait until the end.</p><div className="row"><button className="btn grow" onClick={() => void more().catch(say)}>5 more minutes</button><button className="btn grow" onClick={() => void stop().catch(say)}>Stop</button></div></>;
  return <><h2>Focus timer</h2><p className="faint">One thing, for a set time. The minutes left stand on the button in the toolbar.</p><div className="seg" role="group" aria-label="How long">{TIMES.map((m) => <button key={m} type="button" aria-pressed={min === m} onClick={() => { store('focus minutes', String(m)); setMin(m); }}>{m}<span className="sr"> minutes</span></button>)}</div><button className="btn main" onClick={() => void begin(min).catch(say)}>Start {min} minutes</button>
    {sites > 0 ? <label className="check"><input type="checkbox" checked={k.block.on} onChange={(e) => void change({ block: { ...k.block, on: e.target.checked } }).catch(say)} />Close my {sites === 1 ? 'distracting site' : `${sites} distracting sites`} meanwhile</label> : <button className="btn link" onClick={leave(() => openSetup('focus'))}>Choose sites to close meanwhile</button>}
    {did.length > 0 && <p className="faint">Today: {did.length} {did.length === 1 ? 'round' : 'rounds'}, {did.reduce((s, x) => s + x.minutes, 0)} minutes.</p>}</>;
}
/** Says plainly how things stand between here and the app. */
function Where({ at, k, n }: { at: At; k: Kept; n: number }) {
  const w = n ? `${n} ${n === 1 ? 'thing waits' : 'things wait'} here until then.` : '';
  if (at === 'none') return <div className="note stack" style={{ gap: '.4rem' }}><p>Connect the extension to your Suprasuta Questionnaire. It takes a minute. {w}</p><button className="btn small" onClick={leave(() => openSetup('connect'))}>Connect</button></div>;
  if (at === 'away') return <p className="note">{k.link.token && k.link.site ? 'Neither the Windows app nor the website is open.' : k.link.token ? 'The Windows app is not open just now.' : 'The website is not open just now, or nobody is signed in there.'} Open it to see what is new. {w}</p>;
  return at === 'asking' && !k.news ? <p className="faint row"><span className="spin" /> Asking the app…</p> : n ? <p className="note">{n} {n === 1 ? 'thing is' : 'things are'} still waiting. <button className="btn link" onClick={leave(() => openSetup('connect'))}>Look why</button></p> : null;
}
const front = async () => { const own = Number(new URLSearchParams(location.search).get('tab')); if (own) return own; const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); if (!t?.id) throw new Error('Open a page first.'); return t.id; };
function Learn({ k, app }: { k: Kept; app: App }) {
  const [told, setTold] = useState(''), n = k.news, take = (part: boolean) => async () => { setTold(''); setTold(await save(await front(), part)); await app.look(); };
  return <><h2>Save this page</h2><div className="row"><Act className="main grow" run={take(false)} slow="Reading the page…">Whole page</Act><Act className="grow" run={take(true)}>Selected text</Act></div>{told ? <p className="note green" role="status">{told}</p> : <p className="faint">Its text goes to your library, and the first part becomes questions. You can also right-click any page.</p>}
    {app.at !== 'none' && n?.parts.learn && <section className="stack" style={{ gap: '.6rem' }}><h2>Revision</h2>{n.due ? <><p><strong>{n.due}</strong> {n.due === 1 ? 'idea is' : 'ideas are'} due.</p>{n.ready ? <button className="btn main" disabled={app.at !== 'there'} onClick={leave(() => openPlay('revise'))}>Revise a few now</button> : <p className="faint">Their questions are not written yet. Open Revise in the app.</p>}</> : <p className="soft">Nothing is due today.</p>}</section>}<Where at={app.at} k={k} n={app.wait.length} /></>;
}
function Today({ k, app }: { k: Kept; app: App }) {
  const [v, setV] = useState(''), [ticked, setTicked] = useState<string[]>([]), n = k.news, on = (p: 'todo' | 'habits') => !n || n.parts[p], tasks = n?.tasks.filter((t) => t.today) ?? [], rest = (n?.open ?? 0) - tasks.length, mine = app.wait.filter((w) => w.what.kind === 'task').map((w) => (w.what as { title: string }).title);
  const act = async (w: Later, news: Kept['news']) => { if (news) await change({ news }); await hand(w); await app.look(); };
  return <>{on('todo') && <><h2>To do</h2><form className="row" onSubmit={(e) => { e.preventDefault(); const title = v.trim(); if (!title) return; setV(''); void act({ kind: 'task', title }, null).catch(say); }}><label className="grow" style={{ flexBasis: '9rem' }}><span className="sr">New task for today</span><input maxLength={300} placeholder="Add a task for today" value={v} onChange={(e) => setV(e.target.value)} /></label><button className="btn small main">Add</button></form>
      {app.at !== 'none' && n && (tasks.length || mine.length ? <ul className="ticks">{tasks.map((t) => <li key={t.id}><label className="check"><input type="checkbox" checked={ticked.includes(t.id)} onChange={() => { if (ticked.includes(t.id)) return; setTicked([...ticked, t.id]); void act({ kind: 'done', id: t.id, done: true }, { ...n, open: n.open - 1, tasks: n.tasks.filter((x) => x.id !== t.id) }).then(() => say(`Done: ${t.title}`)).catch(say); }} /><span>{t.important && <span aria-label="Important" role="img">★ </span>}{t.title}{t.due && t.due < n.today && <span className="faint"> (since {new Date(t.due + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })})</span>}</span></label></li>)}{mine.map((t, i) => <li key={`w${i}`} className="faint">{t} (waiting)</li>)}</ul> : <p className="soft">Nothing planned for today.</p>)}{app.at !== 'none' && rest > 0 && <p className="faint">{rest} more {rest === 1 ? 'task' : 'tasks'} in the app.</p>}{app.at === 'none' && mine.length > 0 && <ul className="ticks">{mine.map((t, i) => <li key={i} className="faint">{t} (waiting)</li>)}</ul>}</>}
    {app.at !== 'none' && n?.parts.habits && n.habits.length > 0 && <><h2>Habits</h2><ul className="ticks">{n.habits.map((h) => <li key={h.id}><label className="check"><input type="checkbox" checked={h.done} onChange={(e) => { const done = e.target.checked; void act({ kind: 'habit', id: h.id, day: n.today, done }, { ...n, habits: n.habits.map((x) => (x.id === h.id ? { ...x, done } : x)) }).catch(say); }} /><span>{h.name}{h.kind === 'break' && <span className="faint"> (kept away from it)</span>}</span></label></li>)}</ul></>}<Where at={app.at} k={k} n={app.wait.length} /></>;
}
function Popup() {
  const k = useKept(), app = useApp(), [tab, setTab] = useState<Tab>(() => (TABS.find(([x]) => x === saved('popup', '')) ?? TABS[0])[0]); if (!k) return null; const show: Record<Tab, () => any> = { rest: () => <Rest k={k} />, focus: () => <Focus k={k} />, learn: () => <Learn k={k} app={app} />, today: () => <Today k={k} app={app} /> };
  return <main className="pop stack"><h1 className="sr">Suprasuta Focus and Learn</h1><div className="seg" role="tablist" aria-label="Parts">{TABS.map(([x, name]) => <button key={x} role="tab" aria-selected={tab === x} onClick={() => { store('popup', x); setTab(x); }}>{name}{x === 'focus' && running(k) && <span className="live" role="img" aria-label="running" />}</button>)}</div><div role="tabpanel" className="stack" aria-label={TABS.find(([x]) => x === tab)![1]}>{show[tab]()}</div><button className="btn link" onClick={leave(() => openSetup(tab === 'rest' ? 'gaze' : tab === 'focus' ? 'focus' : 'connect'))}>{tab === 'rest' ? 'Picture, sound, voice and affirmations' : 'Settings'}</button><Toast /></main>;
}
createRoot(document.getElementById('root')!).render(<Popup />);
