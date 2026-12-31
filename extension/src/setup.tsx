import './road.ts';
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { say, Toast } from '../../web/src/lib.tsx';
import { Gaze } from '../../web/src/settle.tsx';
import '../../web/src/styles.css';
import { SITE } from '../../shared/companion.ts';
import { keep, kept, type Kept } from './keep.ts';
import { EVERY } from './remind.ts';
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
export const every = (n: number) => (n ? n < 60 ? `Every ${n} minutes` : n === 60 ? 'Every hour' : n === 90 ? 'Every hour and a half' : 'Every two hours' : 'Never');
function Setup() {
  const [k, setK] = useState<Kept | null>(null), [n, setN] = useState(0), load = useCallback(() => kept().then(setK), []); useEffect(() => { void load(); const f = (c: Record<string, chrome.storage.StorageChange>) => { void load(); if (c.prefs && document.hidden) setN((x) => x + 1); }; chrome.storage.onChanged.addListener(f); return () => chrome.storage.onChanged.removeListener(f); }, [load]); // words sent by the website while this page waits in another tab
  if (!k) return null; const r = k.remind, set = (x: Partial<typeof r>) => void keep({ remind: { ...r, ...x } }).catch(say);
  return <div className="shell bare"><main className="study stack"><header className="row"><span className="mark">ॐ</span><div className="grow"><h1>Gaze Break</h1><p className="soft">A few quiet minutes for your eyes and your mind, without leaving the browser.</p></div></header>
    {!k.agreed ? <section className="card gold stack"><h2>Before the first time</h2><p><strong>Please do not use this</strong> if you have epilepsy or patterns make you unwell, if you have had psychosis or often feel cut off from reality, or while you are driving or looking after someone. It does not flash, and you can stop at any moment with Esc.</p><p>It is a way to rest. It is not a treatment, and it does not replace a doctor.</p><div><button className="btn main" onClick={() => void keep({ agreed: true }).catch(say)}>I have read this</button></div></section> : <>
      <section className="card teal stack"><h2>Remind me</h2><div className="grid"><label>How often<select value={r.every} onChange={(e) => set({ every: +e.target.value })}>{EVERY.map((x) => <option key={x} value={x}>{every(x)}</option>)}</select></label>{r.every > 0 && <><label>From<select value={r.from} onChange={(e) => set({ from: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label><label>Until<select value={r.to} onChange={(e) => set({ to: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}</select></label></>}</div><p className="faint">{r.every ? 'Counted from your last finished break, and only while the browser runs. If nothing appears, look at the notification settings of your computer.' : 'You can always start a break from the button in the toolbar.'}</p></section>
      <Gaze key={n} done={(_, d) => { if (!d.early) void keep({ last: Date.now() }); say(d.say); setN((x) => x + 1); }} /></>}
    <p className="faint">Everything you write here stays in this browser on this computer. Nothing is sent anywhere, and there is no account. <a href={`${SITE}/gaze-break-privacy.html`} target="_blank" rel="noreferrer">Privacy</a> · Part of <a href={SITE} target="_blank" rel="noreferrer">Suprasuta Questionnaire</a> · Version {chrome.runtime.getManifest().version_name}</p></main><Toast /></div>;
}
createRoot(document.getElementById('root')!).render(<Setup />);
