// Mock exams: the objectives of an exam, which ideas belong to them, a timed paper, its result, and readiness over weeks.
// Every answer becomes an ordinary answer when the exam is handed in, so mastery, revision dates and progress need nothing new.
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AiError } from './ai/llm.ts';
import type { AiMode, Router } from './ai/router.ts';
import { newId, type Row } from './db.ts';
import { insertQuestion } from './jobs.ts';
import { byWords, CLOSE, compose, known, matchIdeas, MOST_IDEAS, readiness, readOutline, readTerms, shares, standing, verdict, writeItems, writeOutline, type Idea, type Objective, type Offer } from './learn/exam.ts';
import type { Attempt } from './learn/mastery.ts';
import type { Marking, Option } from './learn/types.ts';
import type { Library } from './library.ts';
import { NotFound, type Study } from './study.ts';

class Replaced extends Error {}
class Wrong extends Error { statusCode = 400; }
export type Grade = (profile: string, q: Row, a: { mode: 'written' | 'mcq'; answer: string; choices?: number[]; felt: number | null }) => Promise<{ attempt: string; marking: Marking }>;
/** A short time without a sign of life still counts. A longer one means the window was closed, and then the clock stands still. */
const QUIET = 45_000;

export function examRoutes(app: FastifyInstance, d: { study: Study; router: Router; lib: Library; grade: Grade }) {
  const { study, router, lib } = d, db = study.db, clock = () => study.clock(), iso = () => new Date(clock()).toISOString();
  const own = (p: string, id: string) => { const e = db.one('SELECT * FROM exams WHERE id=? AND profile_id=?', id, p); if (!e) throw new NotFound('That exam is not here any more.'); return e; };
  const paper = (p: string, id: string) => { const x = db.one('SELECT x.*, e.name, e.profile_id FROM papers x JOIN exams e ON e.id=x.exam_id WHERE x.id=? AND e.profile_id=?', id, p); if (!x) throw new NotFound('That mock exam is not here any more.'); return x; };
  const books = (exam: string) => db.all('SELECT d.id, d.title, d.ai_mode FROM exam_books b JOIN documents d ON d.id=b.document_id WHERE b.exam_id=? ORDER BY d.created_at', exam);
  const goals = (exam: string) => db.all('SELECT * FROM objectives WHERE exam_id=? ORDER BY idx', exam).map((o) => ({ ...o, details: JSON.parse(o.details) as string[] }) as Row);
  const links = (exam: string) => { const m = new Map<string, Row[]>(); for (const r of db.all('SELECT x.objective_id, x.by, c.id, c.name, c.document_id FROM objective_ideas x JOIN objectives o ON o.id=x.objective_id JOIN concepts c ON c.id=x.concept_id WHERE o.exam_id=? ORDER BY c.idx', exam)) m.set(r.objective_id, [...(m.get(r.objective_id) ?? []), r]); return m; };
  const size = (exam: string) => db.one('SELECT count(*) n FROM concepts c JOIN exam_books b ON b.document_id=c.document_id WHERE b.exam_id=?', exam)!.n as number;
  const ideasOf = (doc: string) => db.all('SELECT id, name, statement FROM concepts WHERE document_id=? ORDER BY idx', doc) as Idea[];
  // Whether a question can be asked in an exam at all: it needs choices, or it is answered in own words and stands alone.
  const usable = "q.status='active' AND q.origin NOT IN ('tutor','teach')";

  // ---------- longer work goes on by itself, and the page asks how far it is
  type Work = { kind: 'match' | 'write' | 'mark'; done: number; total: number; made: number; error: string }; const work = new Map<string, Work>();
  const start = (id: string, kind: Work['kind'], total: number, run: (w: Work) => Promise<void>) => { if (work.get(id) && !work.get(id)!.error) return; const w: Work = { kind, done: 0, total, made: 0, error: '' }; work.set(id, w); void run(w).then(() => { if (work.get(id) === w) work.delete(id); }, (e) => { if (e instanceof Replaced) return; w.error = e instanceof AiError || (e as any).statusCode ? (e as Error).message : 'Something went wrong. Please try again.'; if (!(e instanceof AiError) && !(e as any).statusCode) console.error('Exam:', (e as Error).message); }); };

  /** Finds the ideas for objectives nobody has set by hand. First by words, at once; then the AI looks again, if there is one. */
  const match = (p: string, exam: string, only?: Set<string>) => {
    const list = goals(exam).filter((o) => !o.fixed && (!only || only.has(o.id))), bs = books(exam); db.run('UPDATE exams SET matched=? WHERE id=?', size(exam), exam); if (!list.length) return;
    db.tx(() => { for (const o of list) db.run('DELETE FROM objective_ideas WHERE objective_id=?', o.id); for (const b of bs) byWords(list as any, ideasOf(b.id)).forEach((f, i) => { for (const x of f.filter((x) => x.fit >= CLOSE).slice(0, MOST_IDEAS)) db.run("INSERT OR IGNORE INTO objective_ideas VALUES(?,?,'words')", list[i].id, x.id); }); });
    if (work.get(exam)?.kind === 'match') work.delete(exam); // a newer list of objectives replaces a search that is still going on
    start(exam, 'match', list.length * bs.length, async (w) => {
      let before = 0; for (const b of bs) {
        if (await study.useAi(p, b.ai_mode as AiMode)) await matchIdeas(router, p, b.ai_mode as AiMode, list as any, ideasOf(b.id), (n, found) => { if (work.get(exam) !== w) throw new Replaced(); w.done = before + n; if (!db.one('SELECT 1 x FROM exams WHERE id=?', exam)) throw new NotFound('That exam is not here any more.'); db.tx(() => { for (const [o, ids] of found) { if (!db.one('SELECT 1 x FROM objectives WHERE id=? AND fixed=0', o)) continue; db.run('DELETE FROM objective_ideas WHERE objective_id=? AND concept_id IN (SELECT id FROM concepts WHERE document_id=?)', o, b.id); for (const c of ids) db.run("INSERT OR IGNORE INTO objective_ideas SELECT ?, id, 'ai' FROM concepts WHERE id=?", o, c); } }); });
        before += list.length; w.done = before; }
    });
  };
  const store = (exam: string, list: Objective[]) => { // what was set by hand for an objective stays when only other lines change
    const old = new Map(goals(exam).map((o) => [`${o.section}|${o.text}`.toLowerCase(), o])), fresh = new Set<string>(), keep = new Set<string>();
    db.tx(() => { list.forEach((o, idx) => { const x = old.get(`${o.section}|${o.text}`.toLowerCase()), details = JSON.stringify(o.details); if (x) { keep.add(x.id); if (JSON.stringify(x.details) !== details) fresh.add(x.id); db.run('UPDATE objectives SET idx=?, weight=?, details=? WHERE id=?', idx, o.weight, details, x.id); } else { const id = newId(); fresh.add(id); keep.add(id); db.insert('objectives', { id, exam_id: exam, idx, section: o.section, weight: o.weight, text: o.text, details }); } }); for (const x of old.values()) if (!keep.has(x.id)) db.run('DELETE FROM objectives WHERE id=?', x.id); }); return fresh;
  };

  const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), Body = z.object({ name: z.string().trim().min(1).max(120), day: DAY.optional(), books: z.array(z.string().max(60)).max(12).default([]), text: z.string().max(60_000), minutes: z.number().int().min(5).max(300).optional(), questions: z.number().int().min(5).max(400).optional() }), Change = z.object({ name: Body.shape.name, day: DAY, books: z.array(z.string().max(60)).max(12), text: Body.shape.text, minutes: z.number().int().min(5).max(300), questions: z.number().int().min(5).max(400) }).partial();
  const outline = (t: string) => { const l = readOutline(t); if (!l.length) throw new Wrong('No objectives were found in this text. Put each objective on a line of its own.'); return l; };
  const setBooks = (p: string, exam: string, ids: string[]) => { for (const b of ids) study.ownDoc(p, b); db.run('DELETE FROM exam_books WHERE exam_id=?', exam); for (const b of new Set(ids)) db.run('INSERT INTO exam_books VALUES(?,?)', exam, b); };

  // ---------- what there is to ask, and how it stands
  const offers = (p: string, exam: string): Offer[] => {
    const seen = new Map(db.all('SELECT question_id q, max(at) at FROM attempts WHERE profile_id=? GROUP BY question_id', p).map((r) => [r.q, Date.parse(r.at)])); for (const r of db.all('SELECT y.question_id q, max(x.started_at) at FROM paper_questions y JOIN papers x ON x.id=y.paper_id JOIN exams e ON e.id=x.exam_id WHERE e.profile_id=? GROUP BY y.question_id', p)) seen.set(r.q, Math.max(seen.get(r.q) ?? 0, Date.parse(r.at)));
    const at = new Map(goals(exam).map((o, i) => [o.id, i])), out: Offer[] = [];
    for (const q of db.all(`SELECT q.id, q.concept_id, q.level, q.origin, q.options IS NOT NULL has, x.objective_id, (SELECT case_id FROM case_questions c WHERE c.question_id=q.id) grp FROM objective_ideas x JOIN objectives o ON o.id=x.objective_id JOIN questions q ON q.concept_id=x.concept_id WHERE o.exam_id=? AND ${usable} ORDER BY q.created_at, q.id`, exam)) if (q.has || q.level >= 3) out.push({ id: q.id, idea: q.concept_id, objective: at.get(q.objective_id)!, kind: !q.has ? 'open' : q.origin === 'exam' ? 'exam' : q.origin === 'case' ? 'case' : q.level >= 2 ? 'plain' : 'easy', group: q.grp ?? null, last: seen.get(q.id) ?? null });
    return out;
  };
  const fresh = (o: Offer) => o.kind !== 'open' && (o.last === null || clock() - o.last > 14 * 86_400_000);
  const state = (p: string, exam: string) => {
    const list = goals(exam), m = links(exam), share = shares(list as any), by = new Map<string, Attempt[]>(); for (const a of db.all('SELECT a.* FROM attempts a WHERE a.profile_id=? AND a.concept_id IN (SELECT x.concept_id FROM objective_ideas x JOIN objectives o ON o.id=x.objective_id WHERE o.exam_id=?) ORDER BY a.at', p, exam)) by.set(a.concept_id, [...(by.get(a.concept_id) ?? []), a as any]);
    const all = offers(p, exam); return list.map((o, i) => { const ideas = (m.get(o.id) ?? []).map((c) => ({ id: c.id, name: c.name, by: c.by, doc: c.document_id, state: known(by.get(c.id) ?? [], clock()) })), mine = all.filter((q) => q.objective === i); return { id: o.id, section: o.section, weight: o.weight, text: o.text, details: o.details, fixed: !!o.fixed, share: share[i], ideas, state: standing(ideas.map((x) => x.state)), questions: mine.filter((q) => q.kind !== 'open').length, fresh: mine.filter(fresh).length }; });
  };
  const left = (x: Row) => Math.max(0, Math.round(x.minutes * 60 - x.used));
  const result = (x: Row) => { const q = db.all('SELECT y.*, a.score, a.category, a.felt afelt FROM paper_questions y LEFT JOIN attempts a ON a.id=y.attempt_id WHERE y.paper_id=? ORDER BY y.idx', x.id), score = q.length ? Math.round(q.reduce((s, r) => s + (r.score ?? 0), 0) / q.length) : 0; return { q, score, right: q.filter((r) => (r.score ?? 0) >= 80).length, answered: q.filter((r) => r.answer || r.choices).length }; };
  const brief = (x: Row) => { const r = result(x); return { id: x.id, state: x.state, at: x.started_at, ended: x.ended_at, minutes: x.minutes, left: left(x), questions: r.q.length, answered: r.answered, score: x.state === 'done' ? r.score : null, right: r.right }; };
  const papers = (exam: string) => db.all('SELECT * FROM papers WHERE exam_id=? ORDER BY started_at DESC', exam);
  const ready = (p: string, exam: string, list = state(p, exam)) => { const done = papers(exam).filter((x) => x.state === 'done' && result(x).q.length >= 10); return readiness(list, done.length, done[0] ? result(done[0]).score : null); };

  app.get('/api/exams', async (req) => ({
    books: db.all("SELECT d.id, d.title, d.ai_mode mode, (SELECT count(*) FROM concepts c WHERE c.document_id=d.id) ideas FROM documents d WHERE d.profile_id=? AND d.status='ready' ORDER BY d.created_at DESC", req.profile).filter((b) => b.ideas > 0),
    exams: db.all('SELECT * FROM exams WHERE profile_id=? ORDER BY created_at DESC', req.profile).map((e) => ({ id: e.id, name: e.name, day: e.day, objectives: db.one('SELECT count(*) n FROM objectives WHERE exam_id=?', e.id)!.n, ready: ready(req.profile, e.id), open: papers(e.id).filter((x) => x.state !== 'done').map(brief)[0] ?? null })),
  }));
  app.post('/api/exams/read', async (req) => { const l = outline(z.object({ text: z.string().max(60_000) }).parse(req.body).text); return { objectives: l, text: writeOutline(l), ...readTerms((req.body as any).text) }; });
  app.post('/api/exams', async (req) => {
    const b = Body.parse(req.body), l = outline(b.text), id = newId(); db.tx(() => { db.insert('exams', { id, profile_id: req.profile, name: b.name, day: b.day ?? null, minutes: b.minutes ?? 60, questions: b.questions ?? 30, created_at: iso() }); setBooks(req.profile, id, b.books); }); store(id, l); match(req.profile, id); return { id };
  });
  app.get('/api/exams/:id', async (req) => {
    const e = own(req.profile, (req.params as any).id), bs = books(e.id);
    // More pages of a book were read since the last search, so there may be ideas for what was a gap. Once the reading is over, the app looks again by itself.
    if (size(e.id) !== e.matched && !work.get(e.id) && !db.one("SELECT 1 x FROM jobs j JOIN exam_books b ON b.document_id=j.document_id WHERE b.exam_id=? AND j.type IN ('scan','process') AND j.state IN ('queued','running')", e.id)) match(req.profile, e.id);
    const list = state(req.profile, e.id), ai: Record<string, boolean> = {}; for (const b of bs) ai[b.id] = await study.useAi(req.profile, b.ai_mode as AiMode);
    return { id: e.id, name: e.name, day: e.day, minutes: e.minutes, questions: e.questions, books: bs.map((b) => ({ id: b.id, title: b.title })), ai: Object.values(ai).some(Boolean), text: writeOutline(goals(e.id) as any), objectives: list, ready: ready(req.profile, e.id, list), papers: papers(e.id).map(brief), work: work.get(e.id) ?? null, has: { all: new Set(offers(req.profile, e.id).filter((o) => o.kind !== 'open').map((o) => o.id)).size, fresh: new Set(offers(req.profile, e.id).filter(fresh).map((o) => o.id)).size } };
  });
  app.put('/api/exams/:id', async (req) => {
    const e = own(req.profile, (req.params as any).id), b = Change.parse(req.body), l = b.text === undefined ? null : outline(b.text), was = books(e.id).map((x) => x.id).sort().join(); db.tx(() => { for (const k of ['name', 'day', 'minutes', 'questions'] as const) if (b[k] !== undefined) db.run(`UPDATE exams SET ${k}=? WHERE id=?`, b[k] as any, e.id); if (b.books) setBooks(req.profile, e.id, b.books); });
    const moved = !!b.books && [...new Set(b.books)].sort().join() !== was, news = l ? store(e.id, l) : new Set<string>(); if (moved) match(req.profile, e.id); else if (news.size) match(req.profile, e.id, news); return { ok: true };
  });
  app.delete('/api/exams/:id', async (req) => { const e = own(req.profile, (req.params as any).id); db.run('DELETE FROM exams WHERE id=?', e.id); work.delete(e.id); return { ok: true }; });
  app.post('/api/exams/:id/match', async (req) => { const e = own(req.profile, (req.params as any).id); match(req.profile, e.id); return { ok: true }; });
  // The person knows best: once they have chosen the ideas of an objective, nothing changes them again.
  app.put('/api/exams/:id/objectives/:oid', async (req) => {
    const { id, oid } = req.params as any, e = own(req.profile, id), b = z.object({ ideas: z.array(z.string().max(60)).max(60) }).parse(req.body); if (!db.one('SELECT 1 x FROM objectives WHERE id=? AND exam_id=?', oid, e.id)) throw new NotFound('That objective is not here any more.');
    db.tx(() => { const was = new Map(db.all('SELECT concept_id, by FROM objective_ideas WHERE objective_id=?', oid).map((r) => [r.concept_id, r.by])); db.run('DELETE FROM objective_ideas WHERE objective_id=?', oid); for (const c of new Set(b.ideas)) { if (!db.one('SELECT 1 x FROM concepts c JOIN exam_books b ON b.document_id=c.document_id WHERE c.id=? AND b.exam_id=?', c, e.id)) throw new Wrong('That idea is not in the books of this exam.'); db.run('INSERT INTO objective_ideas VALUES(?,?,?)', oid, c, was.get(c) ?? 'me'); } db.run('UPDATE objectives SET fixed=1 WHERE id=?', oid); }); return { ok: true };
  });
  app.get('/api/exams/:id/ideas', async (req) => { const e = own(req.profile, (req.params as any).id); return books(e.id).map((b) => ({ id: b.id, title: b.title, ideas: ideasOf(b.id).map(({ id, name }) => ({ id, name })) })); });

  /** Writes exam questions where there are too few that were not seen lately. A few ideas per request, never more than twelve requests at once. */
  app.post('/api/exams/:id/write', async (req) => {
    const e = own(req.profile, (req.params as any).id), b = z.object({ count: z.number().int().min(5).max(120) }).parse(req.body), p = req.profile, list = state(p, e.id), bs = books(e.id), can = new Map<string, AiMode>(); for (const x of bs) if (await study.useAi(p, x.ai_mode as AiMode)) can.set(x.id, x.ai_mode as AiMode);
    if (!can.size) throw new Wrong('Writing exam questions needs an AI. Connect a free one under AI, or start Ollama for a private book.'); if (!list.some((o) => o.ideas.length)) throw new Wrong('No objective has an idea of your books yet.');
    const share = list.map((o) => (o.ideas.length ? o.share : 0)), sum = share.reduce((a, x) => a + x, 0) || 1, todo: { doc: string; id: string; have: number }[] = [], taken = new Set<string>(), count = new Map(db.all(`SELECT concept_id c, count(*) n FROM questions q WHERE ${usable} AND q.origin='exam' GROUP BY concept_id`).map((r) => [r.c, r.n as number]));
    list.forEach((o, i) => { let lack = Math.ceil((share[i] / sum) * b.count) - o.fresh; for (const c of [...o.ideas].sort((x, y) => (count.get(x.id) ?? 0) - (count.get(y.id) ?? 0))) if (lack > 0 && can.has(c.doc) && !taken.has(c.id) && (count.get(c.id) ?? 0) < 6) { taken.add(c.id); todo.push({ doc: c.doc, id: c.id, have: count.get(c.id) ?? 0 }); lack--; } });
    if (!todo.length) throw new Wrong('There are enough new questions for this exam.'); const packs: { doc: string; ids: string[] }[] = []; for (const doc of can.keys()) { const m = todo.filter((t) => t.doc === doc).map((t) => t.id); for (let i = 0; i < m.length; i += 4) packs.push({ doc, ids: m.slice(i, i + 4) }); } const now = packs.slice(0, 12);
    start(e.id, 'write', now.reduce((s, x) => s + x.ids.length, 0), async (w) => { let empty = 0; for (const k of now) {
      const targets = k.ids.map((c) => { const r = db.one('SELECT id, name, statement FROM concepts WHERE id=?', c); return r && { id: r.id, name: r.name, statement: r.statement, source: study.sourceText(c).slice(0, 1600), levels: [4] }; }).filter((t) => !!t), earlier = db.all(`SELECT prompt FROM questions WHERE origin='exam' AND concept_id IN (${k.ids.map(() => '?').join(',')}) ORDER BY created_at DESC LIMIT 12`, ...k.ids).map((r) => r.prompt as string); if (!targets.length) { w.done += k.ids.length; continue; }
      const made = await writeItems(router, p, can.get(k.doc)!, targets, earlier); if (!db.one('SELECT 1 x FROM documents WHERE id=?', k.doc)) throw new NotFound('That book is not here any more.'); db.tx(() => { for (const m of made) if (db.one('SELECT 1 x FROM concepts WHERE id=?', m.conceptId)) insertQuestion(db, k.doc, m.conceptId, m.q, 'exam'); }); lib.touch(k.doc); w.made += made.length; w.done += k.ids.length; empty = made.length ? 0 : empty + 1; if (empty >= 3) break; }
      if (!w.made) throw new Wrong('The AI did not write a question that was good enough, so nothing was kept. Please try again, or use another AI.'); }); return { ok: true };
  });

  // ---------- one exam from start to result
  app.post('/api/exams/:id/papers', async (req) => {
    const e = own(req.profile, (req.params as any).id), b = z.object({ count: z.number().int().min(5).max(120), minutes: z.number().int().min(5).max(300), mix: z.enum(['choices', 'some', 'many']).default('choices') }).parse(req.body), open = papers(e.id).find((x) => x.state !== 'done'); if (open) throw new Wrong('One mock exam is still open. Finish it or remove it first.');
    const list = goals(e.id), picked = compose(offers(req.profile, e.id), shares(list as any), b.count, clock(), { choices: 0, some: 0.2, many: 0.5 }[b.mix]); if (picked.length < 5) throw new Wrong(`There ${picked.length === 1 ? 'is only 1 question' : `are only ${picked.length} questions`} for this exam so far. At least 5 are needed. Let the AI write some, or answer a few ordinary questions of the book first.`);
    const id = newId(); db.tx(() => { db.run('UPDATE exams SET minutes=?, questions=? WHERE id=?', b.minutes, b.count, e.id); db.insert('papers', { id, exam_id: e.id, minutes: b.minutes, started_at: iso() }); picked.forEach((o, idx) => db.insert('paper_questions', { paper_id: id, question_id: o.id, idx, objective: list[o.objective].text, section: list[o.objective].section })); }); alive.set(id, clock()); return { id, questions: picked.length };
  });
  const alive = new Map<string, number>();
  /** Adds the time since the last sign of life. When the time is over, the exam hands itself in. */
  const tick = (x: Row) => { if (x.state !== 'open') return x; const t = clock(), was = alive.get(x.id); alive.set(x.id, t); if (was !== undefined && t > was && t - was <= QUIET) { x.used += (t - was) / 1000; db.run('UPDATE papers SET used=? WHERE id=?', x.used, x.id); } if (left(x) <= 0) hand(x); return x; };
  const hand = (x: Row) => { if (x.state === 'open') { x.state = 'marking'; x.ended_at = iso(); db.run("UPDATE papers SET state='marking', ended_at=? WHERE id=?", x.ended_at, x.id); alive.delete(x.id); } mark(x); };
  /** Marks what is not marked yet. If the app was closed in between, it goes on where it stopped. */
  const mark = (x: Row) => { const todo = db.all("SELECT * FROM paper_questions WHERE paper_id=? AND attempt_id IS NULL AND (answer<>'' OR choices IS NOT NULL) ORDER BY choices IS NULL, idx", x.id); start(x.id, 'mark', todo.length, async (w) => { for (const y of todo) { const q = db.one('SELECT q.*, d.ai_mode FROM questions q JOIN documents d ON d.id=q.document_id WHERE q.id=?', y.question_id); if (q) { const r = await d.grade(x.profile_id, q, y.choices ? { mode: 'mcq', answer: '', choices: JSON.parse(y.choices), felt: y.felt } : { mode: 'written', answer: y.answer, felt: y.felt }); db.run('UPDATE paper_questions SET attempt_id=? WHERE paper_id=? AND question_id=?', r.attempt, x.id, y.question_id); } w.done++; } db.run("UPDATE papers SET state='done' WHERE id=?", x.id); x.state = 'done'; }); };
  const order = (id: string, o: Option[]) => o.map((_, i) => i).sort((a, b) => { const k = (i: number) => createHash('sha256').update(`${id}${i}${o[i].text}`).digest('hex'); return k(a).localeCompare(k(b)); }); // the same order each time this exam is opened
  const show = async (req: FastifyRequest, x: Row) => {
    const rows = db.all('SELECT y.*, q.prompt, q.options, q.origin, q.reference, q.concept_id, c.name idea, c.document_id doc FROM paper_questions y JOIN questions q ON q.id=y.question_id JOIN concepts c ON c.id=q.concept_id WHERE y.paper_id=? ORDER BY y.idx', x.id), scene = (q: string) => { const c = db.one('SELECT c.role, c.situation, c.facts FROM case_questions z JOIN cases c ON c.id=z.case_id WHERE z.question_id=?', q); return c ? { role: c.role, situation: c.situation, facts: JSON.parse(c.facts) } : null; };
    const base = { id: x.id, exam: x.exam_id, name: x.name, state: x.state, minutes: x.minutes, left: left(x), at: x.started_at, work: work.get(x.id) ?? null }; if (x.state === 'marking' && !work.get(x.id)) { mark(x); if (x.state !== 'done') base.work = work.get(x.id) ?? null; }
    if (x.state !== 'done') return { ...base, ask: x.state !== 'open' ? [] : rows.map((r) => { const o: Option[] | null = r.options ? JSON.parse(r.options) : null; return { id: r.question_id, prompt: r.prompt, scene: r.origin === 'case' ? scene(r.question_id) : null, choices: o ? order(x.id + r.question_id, o).map((i) => ({ key: i, text: o[i].text })) : null, choose: o ? o.filter((y) => y.correct).length : 0, answer: r.answer, picked: r.choices ? JSON.parse(r.choices) : [], felt: r.felt, flagged: !!r.flagged }; }) };
    const got = new Map(db.all('SELECT a.* FROM paper_questions y JOIN attempts a ON a.id=y.attempt_id WHERE y.paper_id=?', x.id).map((a) => [a.id, a])), lines = rows.map((r) => { const a = got.get(r.attempt_id), o: Option[] | null = r.options ? JSON.parse(r.options) : null, mine: number[] = r.choices ? JSON.parse(r.choices) : []; return { id: r.question_id, objective: r.objective, section: r.section, prompt: r.prompt, scene: r.origin === 'case' ? scene(r.question_id) : null, idea: r.idea, conceptId: r.concept_id, reference: r.reference, answer: a?.answer ?? r.answer, answered: !!(r.answer || r.choices), flagged: !!r.flagged, felt: r.felt as number | null, score: (a?.score ?? 0) as number, category: (a?.category ?? 'insufficient') as string, improve: a && !o ? (JSON.parse(a.result).improve as string) : '', options: o ? order(x.id + r.question_id, o).map((i) => ({ ...o[i], mine: mine.includes(i) })) : null }; });
    const sets = new Map<string, typeof lines>(); for (const l of lines) sets.set(`${l.section}|${l.objective}`, [...(sets.get(`${l.section}|${l.objective}`) ?? []), l]); const e = goals(x.exam_id), share = shares(e as any), r = result(x), earlier = papers(x.exam_id).filter((y) => y.state === 'done' && y.started_at < x.started_at)[0];
    return { ...base, used: Math.round(Math.min(x.used, x.minutes * 60)), score: r.score, right: r.right, answered: r.answered, before: earlier ? result(earlier).score : null, lines, objectives: [...e.map((o, i) => ({ id: o.id as string, section: o.section as string, text: o.text as string, share: share[i], ...verdict(sets.get(`${o.section}|${o.text}`) ?? []) })), ...[...sets].filter(([k]) => !e.some((o) => `${o.section}|${o.text}` === k)).map(([, l]) => ({ id: '', section: l[0].section, text: l[0].objective, share: 0, ...verdict(l) }))] };
  };
  app.get('/api/exams/papers/:id', async (req) => show(req, tick(paper(req.profile, (req.params as any).id))));
  app.post('/api/exams/papers/:id/tick', async (req) => { const x = tick(paper(req.profile, (req.params as any).id)); return { state: x.state, left: left(x) }; });
  app.post('/api/exams/papers/:id/pause', async (req) => { const x = tick(paper(req.profile, (req.params as any).id)); alive.delete(x.id); return { state: x.state, left: left(x) }; });
  app.put('/api/exams/papers/:id/answers/:q', async (req) => {
    const { id, q } = req.params as any, x = tick(paper(req.profile, id)), b = z.object({ answer: z.string().max(8000).optional(), picked: z.array(z.number().int().min(0).max(9)).max(6).optional(), felt: z.number().int().min(1).max(4).nullable().optional(), flagged: z.boolean().optional() }).parse(req.body), r = db.one('SELECT y.*, q.options FROM paper_questions y JOIN questions q ON q.id=y.question_id WHERE y.paper_id=? AND y.question_id=?', id, q); if (!r) throw new NotFound('That question is not part of this exam.');
    if (x.state !== 'open') return { state: x.state, left: 0 }; const o: Option[] | null = r.options ? JSON.parse(r.options) : null; if (b.picked) { const mine = [...new Set(b.picked)]; if (!o || mine.some((i) => !o[i]) || mine.length > o.filter((y) => y.correct).length) throw new Wrong('That is not one of the choices.'); db.run('UPDATE paper_questions SET choices=? WHERE paper_id=? AND question_id=?', mine.length ? JSON.stringify(mine) : null, id, q); }
    if (b.answer !== undefined) { if (o) throw new Wrong('This question is answered by choosing.'); db.run('UPDATE paper_questions SET answer=? WHERE paper_id=? AND question_id=?', b.answer.trim(), id, q); } if (b.felt !== undefined) db.run('UPDATE paper_questions SET felt=? WHERE paper_id=? AND question_id=?', b.felt, id, q); if (b.flagged !== undefined) db.run('UPDATE paper_questions SET flagged=? WHERE paper_id=? AND question_id=?', +b.flagged, id, q); return { state: x.state, left: left(x) };
  });
  app.post('/api/exams/papers/:id/hand-in', async (req) => { const x = tick(paper(req.profile, (req.params as any).id)); if (x.state === 'done') return { state: x.state }; if (work.get(x.id)?.error) work.delete(x.id); hand(x); return { state: x.state }; });
  app.delete('/api/exams/papers/:id', async (req) => { const x = paper(req.profile, (req.params as any).id); db.run('DELETE FROM papers WHERE id=?', x.id); alive.delete(x.id); work.delete(x.id); return { ok: true }; });
}
/** The ideas of one objective, for practising just that. */
export const ideasFor = (study: Study, profile: string, objective: string): string[] => { if (!study.db.one('SELECT 1 x FROM objectives o JOIN exams e ON e.id=o.exam_id WHERE o.id=? AND e.profile_id=?', objective, profile)) throw new NotFound('That objective is not here any more.'); return study.db.all('SELECT concept_id c FROM objective_ideas WHERE objective_id=?', objective).map((r) => r.c); };
