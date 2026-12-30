// One idea over time: every answer as a dot, at its mark, with what it proved. Dots are joined only to help the eye.
import { useState } from 'react';
import { LEVEL } from './lib.tsx';
type E = { id: string; at: string; level: number; score: number | null; proves: string | null; revealed: boolean; category: string };
const HUE: Record<string, string> = { Recognises: '#5b8fd0', Recalls: '#d99a2b', Understands: '#1f9a96', Applies: 'var(--good)' }, W = 600, H = 190, L = 34, R = 14, T = 14, B = 26;
export function Marks({ list }: { list: E[] }) {
  const [at, setAt] = useState<number | null>(null), e = [...list].filter((x) => x.score !== null).reverse(); if (e.length < 2) return null;
  const t = e.map((x) => Date.parse(x.at)), a = Math.min(...t), z = Math.max(...t), day = (n: number) => new Date(n).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), same = z - a < 3_600_000;
  const X = (i: number) => (same ? L + ((i + 0.5) * (W - L - R)) / e.length : L + 8 + ((t[i] - a) * (W - L - R - 16)) / (z - a)), Y = (s: number) => T + ((100 - s) * (H - T - B)) / 100, tell = (x: E) => `${new Date(x.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}: ${x.score}%, ${LEVEL[x.level]}. ${x.proves ? `Proof that you ${x.proves.toLowerCase().replace(/s$/, '').replace('applie', 'apply')} it` : 'Practice, not proof'}`;
  const used = [...new Set(e.map((x) => x.proves).filter(Boolean))] as string[];
  return <section className="card teal"><h2>This idea over time</h2><p className="faint" role="status">{at === null ? 'Each dot is one answer. A filled dot is proof, a hollow one is practice.' : tell(e[at])}</p>
    <svg className="marks" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Marks over time. ${e.slice(-12).map(tell).join('; ')}`} onPointerLeave={() => setAt(null)}>
      {[0, 50, 100].map((s) => <g key={s}><line x1={L} x2={W - R} y1={Y(s)} y2={Y(s)} stroke="var(--line)" /><text x={L - 6} y={Y(s) + 4} textAnchor="end">{s}</text></g>)}
      <polyline points={e.map((x, i) => `${X(i)},${Y(x.score!)}`).join(' ')} fill="none" stroke="var(--line-strong)" strokeWidth="1.5" />
      {e.map((x, i) => <circle key={x.id} cx={X(i)} cy={Y(x.score!)} r={at === i ? 8 : 6} fill={x.proves ? HUE[x.proves] : 'var(--raised)'} stroke={x.proves ? HUE[x.proves] : 'var(--ink-faint)'} strokeWidth="2" onPointerEnter={() => setAt(i)} />)}
      <text x={L} y={H - 6}>{day(a)}</text><text x={W - R} y={H - 6} textAnchor="end">{same ? 'Same day' : day(z)}</text></svg>
    {used.length > 0 && <div className="row" style={{ marginTop: '.5rem' }}>{Object.keys(HUE).filter((k) => used.includes(k)).map((k) => <span key={k} className="chip" style={{ '--c': HUE[k] } as any}>{k}</span>)}</div>}</section>;
}
