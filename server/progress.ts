// Everything the learner has done, as one row per day, plus the detail behind it. The rows are also stored, so taking a book out does not erase the history.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CATALOGUE } from '../shared/catalogue.ts';
import { MARKS, planned, plus, type Habit } from '../shared/habits.ts';
import { none, type Key, type Row as Day } from '../shared/measure.ts';
import { newId, type Db } from './db.ts';
import { mastery, type Attempt } from './learn/mastery.ts';
import { NotFound } from './study.ts';
import { dayOf } from './tasks.ts';

const PUZZLE = new Map(CATALOGUE.map((c) => [c.id, c.name])), MEM: Record<string, string> = { words: 'Word list', names: 'People and names', numbers: 'Numbers', missing: 'What is new?', grid: 'Pattern memory' }, ATT: Record<string, string> = { breath: 'Count your breaths', watch: 'Steady watch', hold: 'Read and hold' }, CALM: Record<string, string> = { settle: '5-4-3-2-1', gaze: 'Gaze and suggest', pause: 'Three-minute pause', scan: 'Body scan' };
export const drillName = (k: string) => PUZZLE.get(k) ?? MEM[k] ?? ATT[k] ?? CALM[k] ?? (k === 'recall' ? 'Memory picture' : k);
export const drillArea = (k: string) => (PUZZLE.has(k) ? 'Puzzles' : MEM[k] || k === 'recall' ? 'Memory' : ATT[k] ? 'Attention' : 'Settling');
const LEARN: Key[] = ['answers', 'scoreSum', 'scored', 'fresh', 'revised', 'revisedSum', 'revisedN'], local = (iso: string) => dayOf(Date.parse(iso));
export const dayShape = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'That is not a real date.');

export function habitsOf(db: Db, p: string): Habit[] { const log = db.all('SELECT l.* FROM habit_log l JOIN habits h ON h.id=l.habit_id WHERE h.profile_id=? ORDER BY l.day', p), ed = db.all('SELECT e.* FROM habit_edits e JOIN habits h ON h.id=e.habit_id WHERE h.profile_id=? ORDER BY e.at', p); return db.all('SELECT * FROM habits WHERE profile_id=? ORDER BY at', p).map((h) => ({ ...(h as any), profile_id: undefined, told: undefined, seen: undefined, log: log.filter((l) => l.habit_id === h.id).map((l) => l.day), edits: ed.filter((e) => e.habit_id === h.id).map((e) => ({ at: e.at, field: e.field, old: e.old, new: e.new })) })); }

/** One row per day, from the first record to today. `forget` lists days whose stored learning totals must be counted afresh. */
export function days(db: Db, p: string, today: string, forget: string[] = []): Day[] {
  const by = new Map<string, Day>(), at = (d: string) => { let x = by.get(d); if (!x) by.set(d, (x = { day: d, ...none() })); return x; }, first = new Map<string, string>();
  for (const a of db.all('SELECT concept_id, score, at FROM attempts WHERE profile_id=? ORDER BY at', p)) { const d = local(a.at), r = at(d), f = first.get(a.concept_id); r.answers++; if (a.score !== null) { r.scoreSum += a.score; r.scored++; } if (!f) { first.set(a.concept_id, d); r.fresh++; } else if (f < d) { r.revised++; if (a.score !== null) { r.revisedSum += a.score; r.revisedN++; } } }
  for (const f of db.all('SELECT started_at, active, concentration FROM focus WHERE profile_id=? AND (answered>0 OR active>=60)', p)) { const r = at(local(f.started_at)); r.sessions++; r.minutes += f.active / 60; if (f.concentration) { r.concSum += f.concentration; r.concN++; } }
  for (const x of db.all('SELECT kind, score, at FROM drills WHERE profile_id=?', p)) { const r = at(local(x.at)); if (PUZZLE.has(x.kind)) { r.puzzles++; r.puzzleSum += x.score; } else if (MEM[x.kind]) { r.memory++; r.memorySum += x.score; } else if (x.kind === 'recall') { r.recall++; if (x.score) r.recallGood++; } else if (ATT[x.kind]) { r.attention++; r.attentionSum += x.score; } else r.settle++; }
  for (const t of db.all("SELECT at, done_at FROM tasks WHERE profile_id=? AND kind='task'", p)) { at(local(t.at)).added++; if (t.done_at) at(local(t.done_at)).tasks++; }
  for (const h of habitsOf(db, p)) { for (const d of h.log) at(d).habits++; const end = h.ended && h.ended < today ? h.ended : today; for (let d = h.start; d <= end; d = plus(d, 1)) if (planned(h, d) || h.log.includes(d)) at(d).planned++; }
  for (const n of db.all("SELECT data FROM brain WHERE profile_id=? AND kind='note'", p)) at(JSON.parse(n.data).day).notes++;
  for (const d of forget) db.run('DELETE FROM days WHERE profile_id=? AND day=?', p, d);
  const old = new Map(db.all('SELECT day, data FROM days WHERE profile_id=?', p).map((r) => [r.day as string, JSON.parse(r.data) as Partial<Day>]));
  for (const [d, o] of old) { const r = at(d); if ((o.answers ?? 0) > r.answers) for (const k of LEARN) r[k] = o[k] ?? 0; }
  const out = [...by.values()].filter((r) => r.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  db.tx(() => { for (const r of out) { const j = JSON.stringify(Object.fromEntries(LEARN.map((k) => [k, r[k]]))); if (r.answers || old.has(r.day)) if (JSON.stringify(old.get(r.day)) !== j) db.run('INSERT INTO days VALUES(?,?,?) ON CONFLICT(profile_id,day) DO UPDATE SET data=excluded.data', p, r.day, j); } });
  return out;
}
/** How many concepts were understood, and retained, at the end of a day. */
export function masteryAt(db: Db, p: string, d: string) { const by = new Map<string, Attempt[]>(); for (const a of db.all('SELECT concept_id, at, level, mode, category, score, certainty, marker, hints, revealed, felt, disputed FROM attempts WHERE profile_id=? ORDER BY at', p)) if (local(a.at) <= d) by.set(a.concept_id, [...(by.get(a.concept_id) ?? []), a as any]); let understood = 0, retained = 0; for (const l of by.values()) { const m = mastery(l, null); if (m.depth >= 3 && m.state !== 'revise') understood++; if (m.state === 'mastered') retained++; } return { tried: by.size, understood, retained }; }
export function kinds(db: Db, p: string, from: string, to: string) { const by = new Map<string, { s: number; l: number | null }[]>(); for (const x of db.all("SELECT kind, score, at, json_extract(detail,'$.level') level FROM drills WHERE profile_id=? ORDER BY at", p)) { const d = local(x.at); if (d >= from && d <= to) by.set(x.kind, [...(by.get(x.kind) ?? []), { s: x.score, l: x.level }]); } return [...by].map(([k, v]) => { const L = v.map((x) => x.l).filter((x) => x !== null) as number[]; return { kind: k, name: drillName(k), area: drillArea(k), times: v.length, firstLevel: L[0] ?? null, lastLevel: L.at(-1) ?? null, best: L.length ? Math.max(...L) : null, average: Math.round(v.reduce((s, x) => s + x.s, 0) / v.length) }; }).sort((a, b) => b.times - a.times); }
export function books(db: Db, p: string) { return db.all('SELECT d.id, d.title, d.created_at at, count(DISTINCT c.id) concepts, (SELECT count(*) FROM attempts a WHERE a.document_id=d.id) answers, (SELECT round(avg(a.score)) FROM attempts a WHERE a.document_id=d.id) average, (SELECT count(DISTINCT a.concept_id) FROM attempts a WHERE a.document_id=d.id) tried FROM documents d LEFT JOIN concepts c ON c.document_id=d.id WHERE d.profile_id=? GROUP BY d.id ORDER BY d.created_at', p).map((b) => ({ ...b, added: local(b.at) })) as any[]; }

/** The story so far: what the learner wrote, together with what the app noticed. */
export function changesOf(db: Db, p: string): { id: string | null; day: string; area: string; title: string; before: string; after: string; auto: boolean }[] {
  const o: ReturnType<typeof changesOf> = db.all('SELECT * FROM changes WHERE profile_id=?', p).map((c) => ({ id: c.id, day: c.day, area: c.area, title: c.title, before: c.before, after: c.after, auto: false })), add = (day: string, area: string, title: string, before = '', after = '') => o.push({ id: null, day, area, title, before, after, auto: true });
  for (const h of habitsOf(db, p)) { add(h.start, 'Habits', `Started: ${h.name}`); for (const m of MARKS) if (h.log[m - 1]) add(h.log[m - 1], 'Habits', `${h.name}: done ${m} times`); for (const e of h.edits) if (['tiny', 'cue', 'days'].includes(e.field)) add(local(e.at), 'Habits', `Adjusted: ${h.name}`, e.field === 'days' ? '' : e.old, e.field === 'days' ? 'Different days' : e.new); if (h.ended) add(h.ended, 'Habits', `Finished with: ${h.name}`); }
  for (const t of db.all("SELECT title, kind, done_at FROM tasks WHERE profile_id=? AND kind<>'task' AND done_at IS NOT NULL", p)) add(local(t.done_at), 'To do', `${t.kind === 'epic' ? 'Epic' : 'Story'} finished: ${t.title}`);
  for (const b of books(db, p)) add(b.added, 'Books', `Added: ${b.title}`);
  const top = new Map<string, number>(); for (const x of db.all("SELECT kind, at, json_extract(detail,'$.level') level FROM drills WHERE profile_id=? AND level IS NOT NULL ORDER BY at", p)) { const w = top.get(x.kind) ?? 0; for (const m of [5, 10]) if (w < m && x.level >= m) add(local(x.at), 'Brain', `${drillName(x.kind)}: reached level ${m}`); top.set(x.kind, Math.max(w, x.level)); }
  return o.sort((a, b) => b.day.localeCompare(a.day));
}

const Text = (n: number, min = 0) => z.string().trim().min(min).max(n);
const HabitIn = z.object({ kind: z.enum(['build', 'break']), name: Text(200, 1), who: Text(200).default(''), cue: Text(200).default(''), place: Text(120).default(''), tiny: Text(200).default(''), pair: Text(300).default(''), ease: Text(300).default(''), reward: Text(300).default(''), days: z.string().regex(/^[01]{7}$/).refine((s) => s.includes('1'), 'Choose at least one day.').default('1111111'), remind: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null) });
const ChangeIn = z.object({ day: dayShape, area: Text(60, 1), title: Text(300, 1), before: Text(1000).default(''), after: Text(1000).default('') });
export function progressRoutes(app: FastifyInstance, db: Db, clock: () => number) {
  const today = () => dayOf(clock()), own = (table: 'habits' | 'changes', p: string, id: string) => { const r = db.one(`SELECT * FROM ${table} WHERE id=? AND profile_id=?`, id, p); if (!r) throw new NotFound('That is not here any more.'); return r; };
  const Range = z.object({ from: dayShape, to: dayShape, from2: dayShape.optional(), to2: dayShape.optional() });
  app.get('/api/progress', async (req) => { const q = Range.parse(req.query), p = req.profile, all = days(db, p, today()), part = (from: string, to: string) => ({ from, to, rows: all.filter((r) => r.day >= from && r.day <= to), start: masteryAt(db, p, plus(from, -1)), end: masteryAt(db, p, to), kinds: kinds(db, p, from, to) }); return { today: today(), first: all[0]?.day ?? null, a: part(q.from, q.to), b: q.from2 && q.to2 ? part(q.from2, q.to2) : null, books: books(db, p) }; });
  app.get('/api/habits', async (req) => ({ today: today(), habits: habitsOf(db, req.profile) }));
  app.post('/api/habits', async (req) => { const b = HabitIn.parse(req.body), id = newId(); db.insert('habits', { id, profile_id: req.profile, ...b, start: today(), at: new Date(clock()).toISOString() }); return { id }; });
  app.put('/api/habits/:id', async (req) => { const h = own('habits', req.profile, (req.params as any).id), b = HabitIn.partial().extend({ ended: z.boolean().optional() }).parse(req.body), sent = new Set(Object.keys(req.body as any)); db.tx(() => { for (const [k, v] of Object.entries(b)) if (sent.has(k)) { if (k === 'ended') { db.run('UPDATE habits SET ended=? WHERE id=?', v ? today() : null, h.id); continue; } if (h[k] === v) continue; db.run(`UPDATE habits SET ${k}=? WHERE id=?`, v as any, h.id); db.insert('habit_edits', { id: newId(), habit_id: h.id, field: k, old: String(h[k] ?? ''), new: String(v ?? ''), at: new Date(clock()).toISOString() }); } }); return { ok: true }; });
  app.post('/api/habits/:id/day', async (req) => { const h = own('habits', req.profile, (req.params as any).id), b = z.object({ day: dayShape, done: z.boolean() }).parse(req.body); if (b.day > today()) throw Object.assign(new Error('That day has not come yet.'), { statusCode: 400 }); if (b.done) { db.run('INSERT OR IGNORE INTO habit_log VALUES(?,?)', h.id, b.day); if (b.day < h.start) db.run('UPDATE habits SET start=? WHERE id=?', b.day, h.id); } else db.run('DELETE FROM habit_log WHERE habit_id=? AND day=?', h.id, b.day); return { ok: true }; });
  app.post('/api/habits/:id/seen', async (req) => { const h = own('habits', req.profile, (req.params as any).id); db.run('UPDATE habits SET seen=? WHERE id=?', today(), h.id); return { ok: true }; });
  app.delete('/api/habits/:id', async (req) => { db.run('DELETE FROM habits WHERE id=?', own('habits', req.profile, (req.params as any).id).id); return { ok: true }; });
  app.get('/api/changes', async (req) => ({ today: today(), changes: changesOf(db, req.profile) }));
  app.post('/api/changes', async (req) => { const id = newId(); db.insert('changes', { id, profile_id: req.profile, ...ChangeIn.parse(req.body), at: new Date(clock()).toISOString() }); return { id }; });
  app.put('/api/changes/:id', async (req) => { const c = own('changes', req.profile, (req.params as any).id), b = ChangeIn.parse(req.body); db.run('UPDATE changes SET day=?, area=?, title=?, before=?, after=? WHERE id=?', b.day, b.area, b.title, b.before, b.after, c.id); return { ok: true }; });
  app.delete('/api/changes/:id', async (req) => { db.run('DELETE FROM changes WHERE id=?', own('changes', req.profile, (req.params as any).id).id); return { ok: true }; });
}

