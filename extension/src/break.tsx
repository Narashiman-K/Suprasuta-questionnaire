import './road.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toast } from '../../web/src/lib.tsx';
import { Gaze } from '../../web/src/settle.tsx';
import '../../web/src/styles.css';
import { keep } from './keep.ts';
/** The window of one break. It opens with the picture and ends with a calm, dark page. */
function Break() {
  const [said, setSaid] = useState<string | null>(null), done = useCallback((_: number, d: any) => { if (!d.early) void keep({ last: Date.now() }); setSaid(d.say); }, []), shut = useRef<HTMLButtonElement>(null); useEffect(() => { shut.current?.focus({ preventScroll: true }); }, [said]);
  return <>{said === null ? <Gaze auto done={done} /> : <main className="after"><section className="stack"><h1>Welcome back</h1><p>{said}</p><div><button ref={shut} className="btn main" onClick={() => window.close()}>Back to my work</button></div></section></main>}<Toast /></>;
}
void chrome.windows.getCurrent().then((w) => { if (w.id && w.type === 'popup' && w.state !== 'fullscreen') return chrome.windows.update(w.id, { state: 'fullscreen' }); }).catch(() => {}); // some browsers open the window at a normal size first
document.documentElement.dataset.theme = 'dark'; createRoot(document.getElementById('root')!).render(<Break />);
