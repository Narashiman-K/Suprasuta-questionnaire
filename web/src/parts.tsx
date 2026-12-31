// What a person wants to see: one tick for every part of the app, the same parts an administrator sees, but only for this profile.
import { useRef, useState } from 'react';
import { AUDIENCES, FEATURES, GROUPS, HIDDEN, nameOf, PURPOSES, type Group } from '../../shared/features.ts';
import { Act, api, say } from './lib.tsx';

const SETS = [{ id: 'everything', name: 'Everything' }, ...PURPOSES.map((p) => ({ id: p.id, name: AUDIENCES.find((a) => a.id === p.id)!.name }))];
/** Places in the menu on the left, so that somebody who looks for one of them finds it at once. */
const MENU: Record<string, string> = { todo: 'To do', library: 'Library', revise: 'Revise', cases: 'Scenarios', exams: 'Exams', brain: 'Brain', focus: 'Brain', habits: 'Brain', progress: 'Progress', gaps: 'Gaps', ai: 'AI' };
export function PartsCard({ session, prefs }: { session: any; prefs: any }) {
  const s = session.data, [mine, setMine] = useState<Record<string, string>>(prefs.data.parts ?? {}), latest = useRef(mine), line = useRef<Promise<unknown>>(Promise.resolve()), may = (id: string) => s.may[id] !== false;
  const on = (id: string): boolean => may(id) && (mine[id] ? mine[id] === 'on' : s.features[id] || s.why?.[id] !== HIDDEN) && (FEATURES.find((f) => f.id === id)!.needs ?? []).every(on), list = FEATURES.filter((f) => !f.all);
  /** One after the other, so that quick clicks cannot overtake each other. */
  const send = (body: object) => (line.current = line.current.then(() => api('/settings', body, 'PUT')).then(() => Promise.all([session.load(), prefs.load()])));
  const set = (id: string, v: boolean) => { latest.current = { ...latest.current, [id]: v ? 'on' : 'off' }; setMine(latest.current); void send({ parts: latest.current }).catch(say); };
  const start = async (id: string) => { latest.current = {}; await send({ parts: {}, purposes: id === 'everything' ? [] : [id] }); setMine({}); say(id === 'everything' ? 'Everything is shown.' : 'The ticks are set. Change any of them as you like.'); }, count = list.filter((f) => on(f.id)).length;
  return <section className="card violet stack" id="parts"><h2>What I want to see</h2><p>Every part has its own tick. Take it away and the part disappears at once, only for you. Nothing is deleted, its reminders stay quiet, and you can bring it back here at any time. Home and Settings always stay.</p>
    {s.chosen && <div className="stack" style={{ gap: '.5rem' }}><p className="soft" id="setsfor">Start from a ready-made choice, then change single parts:</p><div className="row" role="group" aria-labelledby="setsfor">{SETS.map((x) => <Act key={x.id} className="small" run={() => start(x.id)}>{x.name}</Act>)}</div></div>}
    <p className="faint" role="status">{count === list.length ? `All ${list.length} parts are shown.` : `${count} of ${list.length} parts are shown.`}</p>
    {(Object.keys(GROUPS) as Group[]).map((g) => <fieldset key={g} className="choices parts"><legend className="name">{GROUPS[g]}</legend>{list.filter((f) => f.group === g).map((f) => { const need = f.needs?.find((n) => !on(n)), no = !may(f.id) ? 'Switched off by your administrator.' : need ? `Needs “${nameOf(need)}”.` : ''; return <label key={f.id} data-below={!!f.needs?.length}><input type="checkbox" checked={on(f.id)} disabled={!!no} aria-label={f.name} aria-describedby={`part-${f.id}`} onChange={(e) => set(f.id, e.target.checked)} /><span><span className="name">{f.name}</span>{MENU[f.id] && <span className="faint"> {MENU[f.id] === 'Brain' ? 'in the menu under Brain' : 'in the menu'}</span>}<br /><span className="faint" id={`part-${f.id}`}>{f.about}{no && <strong> {no}</strong>}</span></span></label>; })}</fieldset>)}</section>;
}
