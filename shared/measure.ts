// What is counted, and how two stretches of time are compared. Everything adds up from one row per day.
export const KEYS = ['answers', 'scoreSum', 'scored', 'fresh', 'revised', 'revisedSum', 'revisedN', 'sessions', 'minutes', 'concSum', 'concN', 'attention', 'attentionSum', 'puzzles', 'puzzleSum', 'memory', 'memorySum', 'recall', 'recallGood', 'settle', 'tasks', 'added', 'habits', 'planned', 'notes'] as const;
export type Key = (typeof KEYS)[number]; export type Totals = Record<Key, number>; export type Row = { day: string } & Totals;
export const none = (): Totals => Object.fromEntries(KEYS.map((k) => [k, 0])) as Totals;
export const total = (rows: Row[]): Totals => { const t = none(); for (const r of rows) for (const k of KEYS) t[k] += r[k]; return t; };
export type Metric = { id: string; name: string; of: (t: Totals) => number | null; unit?: '%' | ' min' | ' of 5'; sample?: (t: Totals) => number; per?: boolean };
const rate = (a: Key, b: Key) => (t: Totals) => (t[b] ? Math.round(t[a] / t[b]) : null);
const count = (id: Key, name: string): Metric => ({ id, name, of: (t) => t[id], per: true });
export type Area = { id: string; name: string; hue: string; main: Metric; more: Metric[]; where: string };
export const AREAS: Area[] = [
  { id: 'learn', name: 'Learning', hue: '#5b8fd0', where: 'library', main: count('answers', 'questions answered'), more: [{ id: 'score', name: 'average mark', unit: '%', of: rate('scoreSum', 'scored'), sample: (t) => t.scored }, count('fresh', 'new concepts tried')] },
  { id: 'revise', name: 'Revision', hue: '#1f9a96', where: 'revise', main: count('revised', 'concepts checked again'), more: [{ id: 'held', name: 'average mark on them', unit: '%', of: rate('revisedSum', 'revisedN'), sample: (t) => t.revisedN }] },
  { id: 'focus', name: 'Focus', hue: '#7c5cc4', where: 'focus/progress', main: { id: 'minutes', name: 'minutes of focused study', of: (t) => Math.round(t.minutes), per: true }, more: [count('sessions', 'sessions'), { id: 'conc', name: 'your concentration rating', unit: ' of 5', of: (t) => (t.concN ? Math.round((10 * t.concSum) / t.concN) / 10 : null), sample: (t) => t.concN }, count('attention', 'attention exercises')] },
  { id: 'puzzle', name: 'Puzzles', hue: '#d99a2b', where: 'brain/puzzles', main: count('puzzles', 'puzzles played'), more: [{ id: 'pscore', name: 'average score', unit: '%', of: rate('puzzleSum', 'puzzles'), sample: (t) => t.puzzles }] },
  { id: 'memory', name: 'Memory', hue: '#c2457f', where: 'brain/memory', main: count('memory', 'memory exercises'), more: [{ id: 'mscore', name: 'average score', unit: '%', of: rate('memorySum', 'memory'), sample: (t) => t.memory }, count('recall', 'memory pictures checked'), { id: 'rgood', name: 'of them remembered', unit: '%', of: (t) => (t.recall ? Math.round((100 * t.recallGood) / t.recall) : null), sample: (t) => t.recall }, count('settle', 'times you settled first')] },
  { id: 'todo', name: 'To do', hue: '#5c9a3a', where: 'todo', main: count('tasks', 'tasks finished'), more: [count('added', 'tasks added')] },
  { id: 'habit', name: 'Habits', hue: '#b4580c', where: 'habits', main: count('habits', 'habits done'), more: [{ id: 'kept', name: 'of planned days kept', unit: '%', of: (t) => (t.planned ? Math.min(100, Math.round((100 * t.habits) / t.planned)) : null), sample: (t) => t.planned }] },
];
export const METRICS = AREAS.flatMap((a) => [a.main, ...a.more].map((m) => ({ ...m, area: a.id, hue: a.hue })));
export const show = (m: Metric, v: number | null) => (v === null ? 'None yet' : v.toLocaleString('en-GB') + (m.unit ?? ''));
/** Compares two stretches. Counts are compared per day, so a week can be set against a month. Averages with fewer than five results are not judged. */
export function change(m: Metric, a: Totals, b: Totals, daysA: number, daysB: number): { a: number | null; b: number | null; dir: -1 | 0 | 1 | null; say: string } {
  const x = m.of(a), y = m.of(b); if (x === null || y === null) return { a: x, b: y, dir: null, say: x === y ? 'Nothing recorded in either' : x === null ? 'Nothing earlier to compare with' : 'Nothing recorded later' };
  if (m.sample && Math.min(m.sample(a), m.sample(b)) < 5) return { a: x, b: y, dir: null, say: 'Too few results to compare fairly' };
  const p = m.per ? x / daysA : x, q = m.per ? y / daysB : y, d = q - p; if (!p && !q) return { a: x, b: y, dir: 0, say: 'None in either' };
  if (Math.abs(d) < (m.per ? Math.max(p, q) * 0.1 : m.unit === '%' ? 3 : 0.2)) return { a: x, b: y, dir: 0, say: 'About the same' };
  const k = m.per ? (p ? (q > p ? (q / p >= 2 ? `${Math.round((10 * q) / p) / 10} times as many` : `${Math.round((100 * d) / p)}% more`) : `${Math.round((-100 * d) / p)}% fewer`) : 'Started') : `${d > 0 ? 'Up' : 'Down'} ${Math.abs(Math.round(d * 10) / 10)}${m.unit === '%' ? ' points' : ''}`;
  return { a: x, b: y, dir: d > 0 ? 1 : -1, say: k + (m.per && p && daysA !== daysB ? ' per day' : '') };
}
/** Groups days for a chart: by day up to a month, by week up to half a year, then by month. */
export function buckets(rows: Row[], from: string, to: string): { label: string; from: string; t: Totals }[] {
  const n = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1, how = n <= 31 ? 'day' : n <= 183 ? 'week' : 'month', out: { label: string; from: string; rows: Row[] }[] = [], by = new Map(rows.map((r) => [r.day, r])); let last = '';
  for (let t = Date.parse(from), i = 0; i < n; i++, t += 86_400_000) { const day = new Date(t).toISOString().slice(0, 10), k = how === 'day' ? day : how === 'week' ? String(Math.floor(i / 7)) : day.slice(0, 7); if (k !== last) { last = k; out.push({ label: new Date(t).toLocaleDateString('en-GB', how === 'month' ? { month: 'short', year: '2-digit', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' }), from: day, rows: [] }); } const r = by.get(day); if (r) out.at(-1)!.rows.push(r); }
  return out.map((b) => ({ label: b.label, from: b.from, t: total(b.rows) }));
}
