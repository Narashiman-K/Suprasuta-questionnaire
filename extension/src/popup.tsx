import './road.ts';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { say, Toast } from '../../web/src/lib.tsx';
import { pictureNow, saved, still, store, Picture } from '../../web/src/settle.tsx';
import '../../web/src/styles.css';
import { keep, kept, type Kept } from './keep.ts';
import { openBreak, openSetup } from './open.ts';
import { EVERY } from './remind.ts';
const leave = (f: () => Promise<unknown>) => () => void f().then(() => window.close()).catch(say);
function Popup() {
  const [k, setK] = useState<Kept | null>(null), [min, setMin] = useState(Number(saved('gaze minutes', '3'))); useEffect(() => { void kept().then(setK); }, []); if (!k) return null; const n = k.prefs.affirmations.length;
  return <main className="pop stack"><div className="row"><div className="popart"><Picture id={pictureNow()} moving={!still()} /></div><div className="grow"><h1>Gaze Break</h1><p className="faint">{n ? `With your ${n === 1 ? 'affirmation' : `${n} affirmations`}` : 'Rest your eyes for a moment'}</p></div></div>
    <div className="seg" role="group" aria-label="How long">{[3, 5, 10].map((m) => <button key={m} type="button" aria-pressed={min === m} onClick={() => { store('gaze minutes', String(m)); setMin(m); }}>{m} min</button>)}</div><button className="btn main" onClick={leave(openBreak)}>Begin</button>
    <label>Remind me<select value={k.remind.every} onChange={(e) => { const remind = { ...k.remind, every: +e.target.value }; setK({ ...k, remind }); void keep({ remind }).catch(say); }}>{EVERY.map((x) => <option key={x} value={x}>{x ? `every ${x} minutes` : 'never'}</option>)}</select></label><button className="btn link" onClick={leave(openSetup)}>Picture, sound, voice and affirmations</button><Toast /></main>;
}
createRoot(document.getElementById('root')!).render(<Popup />);
