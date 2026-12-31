import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, can, go, ONLINE, say, setAllowed, Toast, useData } from './lib.tsx';
import { Admin } from './admin.tsx';
import { CaseRun, CasesHome } from './cases.tsx';
import { Doc } from './doc.tsx';
import { Study } from './study.tsx';
import { Teach, TeachHome } from './teach.tsx';
import { happened, Ringing, Todo } from './todo.tsx';
import { Habits } from './habits.tsx';
import { Progress } from './progress.tsx';
import { Brain } from './brain.tsx';
import { FocusHome, Focusing } from './focus.tsx';
import { remember, setOwner, takeResume, theme } from './remember.ts';
import { Ai, Concept, Gaps, Home, Library, Revise, Settings, SignIn } from './screens.tsx';
import { Foot, Gate } from './agree.tsx';
import { useBridge } from './companion.tsx';
import { Boot } from './online/place.tsx';
import { Welcome } from './welcome.tsx';
import { ExamsHome, ExamView, Paper } from './exams.tsx';
import './styles.css';

const I: Record<string, string> = { exams: 'M6 4h12v17H6zM9 2.5h6V6H9zM9 11l1.5 1.5L13.5 9.5M9 17h6', cases: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', home: 'M3 11l9-8 9 8M5 10v10h14V10', library: 'M4 4h5v16H4zM10 4h5v16h-5zM16 5l4-1 1 15-4 1z', revise: 'M20 12a8 8 0 1 1-2.5-5.8M20 3v4h-4', gaps: 'M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11zM12 8v4M12 14.5v.1', ai: 'M12 3v3M12 18v3M3 12h3M18 12h3M8 8h8v8H8z', habits: 'M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4M9 12l2.2 2.2L15.5 10', progress: 'M4 20h16M7 16v-4M12 16V6M17 16v-7', todo: 'M4 6.5l1.5 1.5L8 5M4 13l1.5 1.5L8 11.5M4 19.5L5.5 21 8 18M11.5 6.5H20M11.5 13H20M11.5 19.5H20', more: 'M5 12h.01M12 12h.01M19 12h.01', brain: 'M12 5a3 3 0 0 0-5.5 1.5A3.5 3.5 0 0 0 5 13a3.5 3.5 0 0 0 4 5 2.5 2.5 0 0 0 3 1zM12 5a3 3 0 0 1 5.5 1.5A3.5 3.5 0 0 1 19 13a3.5 3.5 0 0 1-4 5 2.5 2.5 0 0 1-3 1zM12 5v14', focus: 'M12 12h.01M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2M12 20v2M2 12h2M20 12h2', settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4' };
const NAV: [string, string][] = [['home', 'Home'], ['todo', 'To do'], ['library', 'Library'], ['revise', 'Revise'], ['cases', 'Scenarios'], ['exams', 'Exams'], ['brain', 'Brain'], ['progress', 'Progress'], ['gaps', 'Gaps'], ['ai', 'AI'], ['settings', 'Settings']];
/** Three places that belong together. The menu shows one entry, Brain, as long as one of them is wanted. */
const MIND: [string, string][] = [['brain', 'Brain'], ['focus', 'Focus'], ['habits', 'Habits']];
const EXTRA = ['cases', 'exams', 'progress', 'gaps', 'ai', 'settings']; // on a phone these are behind More
/** Which feature a page belongs to. A page that is not listed always works. */
const PAGE: Record<string, string> = { todo: 'todo', habits: 'habits', library: 'library', doc: 'learn', concept: 'learn', study: 'learn', revise: 'revise', gaps: 'gaps', ai: 'ai', cases: 'cases', case: 'cases', exams: 'exams', exam: 'exams', paper: 'exams', teach: 'teach', focus: 'focus', focusing: 'focus', brain: 'brain', progress: 'progress' };
function App() { return <><Screens /><Foot /></>; }
function Screens() {
  const s = useData('/session'), [hash, set] = useState(location.hash.slice(1) || 'home'), [more, setMore] = useState(false), prefs = useData(s.data?.profile ? '/settings' : null), over = useData(s.data?.profile ? '/overview' : null, 30_000);
  useEffect(() => { const f = () => { set(location.hash.slice(1) || 'home'); setMore(false); window.scrollTo(0, 0); void over.load(); void s.load(); document.querySelector<HTMLElement>('main')?.focus(); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, [over.load, s.load]);
  useEffect(() => { const m = new URLSearchParams(location.search).get('signin'); if (m) { history.replaceState(null, '', '/'); say(m); } }, []);
  useEffect(() => { if (s.data?.profile) happened('open'); }, [s.data?.profile?.id]);
  useBridge(s.data?.profile?.id);
  if (s.data?.profile) setOwner(s.data.profile.id); if (s.data) setAllowed(s.data.features ?? {});
  useEffect(() => { void theme.get().then((t) => { if (t && !prefs.data) document.documentElement.dataset.theme = t; }); }, []); // the last look, before anyone has signed in
  useEffect(() => { if (prefs.data) { document.documentElement.dataset.theme = prefs.data.theme; void theme.set(prefs.data.theme); window.desktop?.look(prefs.data.theme); const { affirmations: _a, affirmationLists: _l, wish: _w, ...plain } = prefs.data; void remember('settings', plain); /* never what somebody wrote */ } }, [prefs.data]);
  // File names and folders, so they can be seen at a glance. Never what is inside them.
  useEffect(() => { if (over.data && can('learn')) void api('/place').then((p) => remember('files', { path: p.path, books: p.books, at: Date.now() })).catch(() => {}); }, [over.data?.documents.length]);
  if (!s.data) return s.error ? <div className="shell bare"><p role="alert">{s.error}</p></div> : null;
  if (s.data.version !== __VERSION__) return <div className="shell bare"><div className="card gold stack" style={{ maxWidth: '34rem', margin: '10vh auto' }}><h2>One more step to finish the update</h2><p>These screens are version {__VERSION__}, but an older copy of the app is still running behind them.</p><p>Double-click <strong>Start Suprasuta Questionnaire.bat</strong> again. It closes the older copy and starts the new one. Your books and answers are safe.</p><div><button className="btn main" onClick={() => location.reload()}>I have done that</button></div></div></div>;
  if (hash.split('/')[0] === 'admin') return <div className="shell bare"><main tabIndex={-1} style={{ outline: 'none' }}><Admin session={s} tab={hash.split('/')[1]} /></main></div>;
  if (!s.data.profile) return <div className="shell bare"><SignIn session={s.data} /></div>;
  const [page, id, extra, a4, a5] = hash.split('/');
  const shut = PAGE[page] && !can(PAGE[page]);
  if (page === 'home' && s.data.welcome) return <div className="shell bare"><main tabIndex={-1}><Welcome name={s.data.profile.name} ask={s.data.chosen} books={can('learn')} done={() => Promise.all([prefs.load(), s.load()])} /></main></div>;
  if (page === 'focusing' && prefs.data && !shut && can('learn')) return <div className="shell bare calm"><main tabIndex={-1}><Ringing focusing /><Focusing key={hash} doc={id === 'all' ? undefined : id} scope={['new', 'again', 'review'].includes(extra) ? extra : 'new'} minutes={Math.min(180, Math.max(1, Number(a4) || 25))} difficulty={a5 ?? 'adaptive'} prefs={prefs.data} title="" /></main></div>;
  if (page === 'case' && id && !shut) return <div className="shell bare"><main tabIndex={-1}><CaseRun key={id} id={id} /></main></div>;
  if (page === 'paper' && id && !shut) return <div className="shell bare"><main tabIndex={-1}><Paper key={id} id={id} /></main></div>;
  if (page === 'teach' && id && !shut) return <div className="shell bare"><main tabIndex={-1}><Teach key={id} id={id} /></main></div>;
  if (page === 'study' && prefs.data && !shut) return <div className="shell bare"><main tabIndex={-1}><Study key={hash} doc={id === 'all' ? undefined : id} scope={(extra?.startsWith('objective=') ? 'concept' : extra?.split('=')[0] || 'new') as any} objective={extra?.startsWith('objective=') ? extra.split('=')[1] : undefined} concept={extra?.startsWith('concept=') ? extra.split('=')[1] : undefined} which={extra?.startsWith('again=') ? extra.split('=')[1].split('+')[0] : undefined} saveTokens={!!extra?.endsWith('+save')} prefs={prefs.data} reloadPrefs={prefs.load} resume={takeResume(hash)} /></main></div>;
  const mind = MIND.filter(([k]) => can(k)), nav = NAV.filter(([k]) => (k === 'brain' ? mind.length > 0 : !PAGE[k] || can(PAGE[k]))), open = (k: string) => go(k === 'brain' ? mind[0][0] : k), mine = shut && s.data.may[PAGE[page]] !== false, extras = nav.filter(([k]) => EXTRA.includes(k));
  const main = shut ? <section className="card stack"><h1>{mine ? 'This part is hidden' : 'This part is switched off'}</h1><p>{mine ? 'You have hidden it. Nothing you made has been deleted, and you can show it again in Settings, under “What I want to see”.' : 'Your administrator has switched it off for you or for everybody here. Nothing you made has been deleted.'}</p><div className="row">{mine && <button className="btn" onClick={() => go('settings')}>Open Settings</button>}<button className="btn main" onClick={() => go('home')}>Go to the home page</button></div></section> : page === 'cases' ? <CasesHome /> : page === 'exams' ? <ExamsHome /> : page === 'exam' && id ? <ExamView key={id} id={id} /> : page === 'library' ? <Library /> : page === 'doc' ? <Doc id={id} tab={extra} /> : page === 'concept' ? <Concept id={id} /> : page === 'revise' ? <Revise o={over} /> : page === 'teach' ? <TeachHome /> : page === 'focus' ? <FocusHome tab={id} /> : page === 'todo' ? <Todo view={id} /> : page === 'habits' ? <Habits tab={id} /> : page === 'progress' ? <Progress key={id} tab={id} /> : page === 'brain' ? <Brain key={id} tab={id} /> : page === 'gaps' ? <Gaps o={over} /> : page === 'ai' ? <Ai prefs={prefs} /> : page === 'settings' ? <Settings prefs={prefs} session={s} /> : <Home o={over} name={s.data.profile.name} />;
  const at = page === 'doc' ? 'library' : page === 'concept' ? 'gaps' : page === 'teach' ? 'revise' : page === 'exam' ? 'exams' : page === 'focus' || page === 'habits' ? 'brain' : page;
  return <div className="shell"><nav className="rail" aria-label="Main">{nav.map(([k, n]) => <button key={k} type="button" className={EXTRA.includes(k) ? 'extra' : undefined} aria-current={at === k ? 'page' : undefined} onClick={() => open(k)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={I[k]} /></svg>{n}{k === 'revise' && over.data?.due.length > 0 && <span className="badge" aria-label={`${over.data.due.length} due`}>{over.data.due.length}</span>}</button>)}<button type="button" className="more" aria-expanded={more} aria-current={EXTRA.includes(at) ? 'page' : undefined} onClick={() => setMore(!more)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d={I.more} /></svg>More</button>{more && <div className="morebox">{extras.map(([k, n]) => <button key={k} type="button" aria-current={at === k ? 'page' : undefined} onClick={() => open(k)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={I[k]} /></svg>{n}</button>)}</div>}</nav><main tabIndex={-1} style={{ outline: 'none' }}><Ringing focusing={false} />{at === 'brain' && mind.length > 1 && <nav className="trio" aria-label="Inside Brain">{mind.map(([k, n]) => <button key={k} type="button" aria-current={page === k ? 'page' : undefined} onClick={() => go(k)}>{n}</button>)}</nav>}{main}</main></div>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Gate>{ONLINE ? <Boot><App /></Boot> : <App />}</Gate><Toast /></StrictMode>);
export { api };
