import './road.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toast } from '../../web/src/lib.tsx';
import { Gaze, Guided, Senses } from '../../web/src/settle.tsx';
import '../../web/src/styles.css';
import { add } from './day.ts';
import { alter, keep } from './keep.ts';
import type { Rest } from './open.ts';
const what = (new URLSearchParams(location.search).get('what') ?? 'gaze') as Rest, NAME: Record<Rest, string> = { gaze: 'Gaze break', pause: 'Three-minute pause', scan: 'Body scan', settle: '5-4-3-2-1' };
/** The window of one break. It opens with the picture or the exercise and ends with a calm, dark page. */
function Break() {
  const [said, setSaid] = useState<string | null>(null), done = useCallback((_: number, d: any) => { if (!d.early) void keep({ last: Date.now() }); const next = String(d.next ?? '').trim(); if (next) void alter((k) => ({ tasks: add(k.tasks, next) })).catch(() => {}); setSaid(next ? `Your next step: ${next}. Begin it now, while your mind is quiet.` : d.say); }, []), shut = useRef<HTMLButtonElement>(null); useEffect(() => { shut.current?.focus({ preventScroll: true }); }, [said]);
  useEffect(() => { if (what === 'gaze' || said !== null) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setSaid('You stopped early. A short pause is still a pause.'); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [said]);
  return <>{said === null ? what === 'gaze' ? <Gaze auto done={done} /> : <main className="calm middle"><div className="study stack"><h1>{NAME[what]}</h1>{what === 'settle' ? <Senses done={done} label="I am ready" /> : <Guided kind={what} done={done} />}<p className="faint">Esc ends it at any moment.</p></div></main> : <main className="after"><section className="stack"><h1>Welcome back</h1><p>{said}</p><div><button ref={shut} className="btn main" onClick={() => window.close()}>Back to my work</button></div></section></main>}<Toast /></>;
}
document.title = NAME[what]; void chrome.windows.getCurrent().then((w) => { if (w.id && w.type === 'popup' && w.state !== 'fullscreen') return chrome.windows.update(w.id, { state: 'fullscreen' }); }).catch(() => {}); // some browsers open the window at a normal size first
document.documentElement.dataset.theme = 'dark'; createRoot(document.getElementById('root')!).render(<Break />);
