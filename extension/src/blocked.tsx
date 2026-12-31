// Shown instead of a site that is closed while the focus timer runs. There is always a way through.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../web/src/styles.css';
import { closed, left, PASS, running, shut, siteOf } from './focus.ts';
import { keep } from './keep.ts';
import { useKept, useNow } from './use.tsx';
const site = siteOf(new URLSearchParams(location.search).get('site') ?? '') ?? '', WAIT = 10;
/** Back to the page that was open, but only if it belongs to this site. */
const to = (() => { try { const u = new URL(decodeURIComponent(location.hash.slice(1))); if (/^https?:$/.test(u.protocol) && (u.hostname === site || u.hostname.endsWith('.' + site))) return u.href; } catch { /* it was opened directly */ } return `https://${site}/`; })();
function Blocked() {
  const k = useKept(), now = useNow(true), [since, setSince] = useState(0), wait = since ? Math.max(0, WAIT - Math.floor((now - since) / 1000)) : WAIT, open = !!k && !closed(k, now).includes(site); useEffect(() => { document.title = open ? site : `${site} is closed for now`; }, [open]); if (!k) return null;
  const visit = async () => { await shut(); location.replace(to); }, pass = async () => { await keep({ pass: { site, until: Date.now() + PASS * 60_000 } }); await visit(); };
  return <main className="after"><section className="stack">{open ? <><h1>{running(k, now) ? `${site} is open` : 'Your focus time is over'}</h1><p>{running(k, now) ? 'You can go there now.' : `${site} is open again. Do you still want to go there?`}</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn main" onClick={() => void visit()}>Open {site}</button></div></>
    : <><h1>{site} can wait</h1><p className="bigtime" role="timer" aria-label="Time left">{left(k.focus!.end - now)}</p><p>You chose to keep it closed while you focus. Go back to the one thing you started.</p>{!since ? <div><button className="btn" onClick={() => setSince(Date.now())}>I really need it</button></div> : wait ? <p role="status">Breathe slowly for {wait} {wait === 1 ? 'second' : 'seconds'}. Is it still needed?</p> : <div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={() => void pass()}>Open it for {PASS} minutes</button><button className="btn main" onClick={() => setSince(0)}>No, back to focus</button></div>}</>}</section></main>;
}
document.documentElement.dataset.theme = 'dark'; createRoot(document.getElementById('root')!).render(<Blocked />);
