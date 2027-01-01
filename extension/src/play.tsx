// The puzzles, all of them, on a page of their own.
import './road.ts';
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { go, say, Toast } from '../../web/src/lib.tsx';
import { DRILLS, Stage } from '../../web/src/train.tsx';
import { nextLevel } from '../../web/src/puzzles.ts';
import '../../web/src/styles.css';
import { CATALOGUE, THEMES } from '../../shared/catalogue.ts';
import { keep, kept, type Kept } from './keep.ts';
import { useKept } from './use.tsx';
/** Short ones, for a small break. */
const QUICK = ['maths', 'sequence', 'weekday', 'anagram', 'oddword', 'analogy', 'look', 'stroop', 'spotodd', 'twins', 'lightson', 'tray', 'matrix', 'turned', 'logic', 'trap'], COLOUR = ['blue', 'rose', 'gold', 'teal', 'violet', 'green'];
/** One of the short ones that was played least, never the same one twice in a row. */
const surprise = (k: Kept, not = '') => { const seen = (id: string) => (k.drills[id] ?? []).length, all = QUICK.filter((x) => x !== not), least = Math.min(...all.map(seen)), fresh = all.filter((x) => seen(x) === least); return `puzzle/${fresh[Math.floor(Math.random() * fresh.length)]}`; };
function Puzzles({ k }: { k: Kept }) {
  const [theme, setTheme] = useState('quick'), list = CATALOGUE.filter((c) => (theme === 'quick' ? QUICK.includes(c.id) : c.theme === theme));
  return <div className="stack"><header className="head"><div><h1>Puzzles</h1><p>One to three minutes between two tasks. Each one grows with you.</p></div><button className="btn main" onClick={() => go(surprise(k))}>Surprise me</button></header><div className="seg" role="group" aria-label="Kind">{[['quick', 'Short ones'], ...Object.entries(THEMES)].map(([t, n]) => <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>{n}</button>)}</div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(13rem,1fr))' }}>{list.map((c, i) => <section key={c.id} className={`card lift stack ${COLOUR[i % 6]}`} style={{ gap: '.5rem' }}><h2>{c.name}</h2><p className="soft">{c.what}</p><div className="row between"><button className="btn small" aria-label={`Play ${c.name}`} onClick={() => go(`puzzle/${c.id}`)}>Play</button>{k.drills[c.id] && <span className="faint">Level {nextLevel(k.drills[c.id])}</span>}</div></section>)}</div><p className="faint">There are {CATALOGUE.length} puzzles. Your results stay in this browser.</p></div>;
}
function Puzzle({ id, k }: { id: string; k: Kept }) {
  const [level] = useState(() => nextLevel(k.drills[id] ?? [])), [res, setRes] = useState<{ score: number; say: string } | null>(null), d = DRILLS[id], end = useCallback((score: number, x: any) => { setRes({ score, say: x.say }); void kept().then((n) => keep({ drills: { ...n.drills, [id]: [...(n.drills[id] ?? []), { score, level }].slice(-10) } })).catch(say); }, [id, level]);
  return <div className="study stack"><div className="row between"><div><h1>{d.name}</h1><p className="faint">Level {level}</p></div><button className="btn small" onClick={() => go('puzzles')}>Leave</button></div>{res ? <section className="card green stack"><h2>How it went</h2><p className="big">{res.score}%</p><p>{res.say}</p><div className="row"><button className="btn main" onClick={() => window.close()}>Back to my work</button><button className="btn" onClick={() => go(surprise(k, id))}>Another one</button></div></section> : <Stage kind={id} level={level} docs={[]} done={end} />}</div>;
}
function Play() {
  const k = useKept(), at = () => location.hash.slice(1), [hash, set] = useState(at); useEffect(() => { const f = () => { set(at()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); if (!k) return null; const [part, id] = hash.split('/');
  if (part === 'surprise') { location.replace('#' + surprise(k)); return null; }
  return <div className="shell bare"><main>{part === 'puzzle' && CATALOGUE.some((c) => c.id === id) ? <Puzzle key={hash} id={id} k={k} /> : <Puzzles k={k} />}</main><Toast /></div>;
}
createRoot(document.getElementById('root')!).render(<Play />);
