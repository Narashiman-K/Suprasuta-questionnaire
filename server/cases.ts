// Scenarios: choosing the ideas, keeping what was written, and showing how it went. The questions are ordinary questions,
// so marks, mastery, revision dates and the second examiner all work as everywhere else.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type AiMode, type Router } from './ai/router.ts';
import { newId, type Row } from './db.ts';
import { insertQuestion, type Jobs } from './jobs.ts';
import { STYLES, writeCase, type Style } from './learn/cases.ts';
import type { Library } from './library.ts';
import { NotFound, type Study } from './study.ts';

class Wrong extends Error { statusCode = 400; }
const STYLE = z.enum(Object.keys(STYLES) as [Style, ...Style[]]);

export function caseRoutes(app: FastifyInstance, d: { study: Study; router: Router; jobs: Jobs; lib: Library }) {
  const { study, router, lib } = d, db = study.db, iso = () => new Date(study.clock()).toISOString();
  const own = (req: FastifyRequest) => { const c = db.one('SELECT c.*, d.title book, d.ai_mode FROM cases c JOIN documents d ON d.id=c.document_id WHERE c.id=? AND d.profile_id=?', (req.params as any).id, req.profile); if (!c) throw new NotFound('That scenario is not here any more.'); return c; };
  const questions = (id: string) => db.all("SELECT q.* FROM case_questions cq JOIN questions q ON q.id=cq.question_id WHERE cq.case_id=? AND q.status='active' ORDER BY cq.idx", id);
  const last = (req: FastifyRequest, q: Row) => db.one('SELECT id, score, category, at FROM attempts WHERE question_id=? AND profile_id=? AND revealed=0 ORDER BY at DESC, rowid DESC LIMIT 1', q.id, req.profile);
  const brief = (req: FastifyRequest, c: Row) => { const a = questions(c.id).map((q) => last(req, q)), scored = a.filter((x) => x && x.score !== null); return { id: c.id, title: c.title, style: c.style, doc: c.document_id, book: c.book, at: c.created_at, questions: a.length, answered: a.filter(Boolean).length, score: scored.length && a.every(Boolean) ? Math.round(scored.reduce((s, x) => s + x!.score, 0) / a.length) : null, last: a.filter(Boolean).map((x) => x!.at).sort().at(-1) ?? null }; };

  app.get('/api/cases', async (req) => {
    const books = db.all("SELECT d.id, d.title, d.ai_mode, (SELECT count(*) FROM concepts c WHERE c.document_id=d.id) ideas FROM documents d WHERE d.profile_id=? AND d.status='ready' ORDER BY d.created_at DESC", req.profile).filter((b) => b.ideas > 0), ready: Row[] = [];
    for (const b of books) ready.push({ id: b.id, title: b.title, ideas: b.ideas, ai: await study.useAi(req.profile, b.ai_mode as AiMode), mode: b.ai_mode });
    return { styles: Object.entries(STYLES).map(([id, s]) => ({ id, name: s.name })), books: ready, writing: writing.has(req.profile), cases: db.all('SELECT c.*, d.title book FROM cases c JOIN documents d ON d.id=c.document_id WHERE d.profile_id=? ORDER BY c.created_at DESC', req.profile).map((c) => brief(req, c)) };
  });

  // Ideas that belong together make a believable situation, so a starting idea is chosen and its neighbours in the book join it.
  const choose = (req: FastifyRequest, doc: string, about: 'mixed' | 'weak', many: number) => {
    const st = study.states(req.profile, doc), used = new Map(db.all('SELECT q.concept_id id, count(*) n FROM case_questions cq JOIN questions q ON q.id=cq.question_id WHERE q.document_id=? GROUP BY q.concept_id', doc).map((r) => [r.id, r.n as number]));
    const all = db.all('SELECT id, name, statement, idx, importance FROM concepts WHERE document_id=? ORDER BY idx', doc).map((c, i) => ({ ...c, i, used: used.get(c.id) ?? 0, m: st.get(c.id)! }) as Row);
    const weak = (c: Row) => c.m.attempts && (c.m.state === 'revise' || c.m.depth < 3); let from = about === 'weak' ? all.filter(weak) : all; if (!from.length) from = all;
    const start = [...from].sort((a, b) => a.used - b.used || b.importance - a.importance || Number(!!b.m.attempts) - Number(!!a.m.attempts) || a.i - b.i)[0]; if (!start) return [];
    return [start, ...all.filter((c) => c !== start).sort((a, b) => Math.abs(a.i - start.i) + a.used * 4 - (Math.abs(b.i - start.i) + b.used * 4)).slice(0, many - 1)];
  };
  // A private AI can need five minutes, longer than a browser waits for one answer. So the work goes on by itself, and the page asks again.
  type Made = { id: string; switched: string | null }; const writing = new Map<string, { work: Promise<Made>; done: boolean }>();
  const wait = async (profile: string): Promise<Made | { writing: true } | { id: null }> => {
    const w = writing.get(profile); if (!w) return { id: null }; let t: NodeJS.Timeout | undefined;
    try { const r = await Promise.race([w.work, new Promise<null>((ok) => { t = setTimeout(ok, Number(process.env.SQ_CASE_WAIT) || 20_000, null); })]); if (!r) return { writing: true }; if (writing.get(profile) === w) writing.delete(profile); return r; }
    catch (e) { if (writing.get(profile) === w) writing.delete(profile); throw e; } finally { clearTimeout(t); }
  };
  app.post('/api/cases', async (req) => {
    const b = z.object({ doc: z.string().max(60), style: STYLE, count: z.number().int().min(2).max(5), about: z.enum(['mixed', 'weak']).default('mixed') }).parse(req.body), x = study.ownDoc(req.profile, b.doc);
    if (!(await study.useAi(req.profile, x.ai_mode as AiMode))) throw new Wrong('Writing a scenario needs an AI. Connect a free one under AI, or start Ollama for a private book.');
    const ideas = choose(req, x.id, b.about, Math.max(3, Math.min(5, b.count + 1))); if (!ideas.length) throw new Wrong('This book has no ideas yet. Process a few pages first.');
    if (writing.get(req.profile)?.done === false) throw new Wrong('A scenario is already being written. One moment.');
    const w = { done: false, work: (async () => {
      const earlier = db.all('SELECT title FROM cases WHERE document_id=? ORDER BY created_at DESC LIMIT 12', x.id).map((r) => r.title as string);
      const made = await writeCase(router, req.profile, x.ai_mode as AiMode, b.style, ideas.map((c) => ({ id: c.id, name: c.name, statement: c.statement, source: study.sourceText(c.id).slice(0, 1800), levels: [8] })), b.count, earlier);
      if (!made) throw new Wrong('The AI did not write a scenario that was good enough, so nothing was kept. Please try again, or choose another style.');
      if (!db.one('SELECT 1 x FROM documents WHERE id=?', x.id)) throw new NotFound('That book is not here any more.');
      const id = newId(); db.tx(() => { db.insert('cases', { id, document_id: x.id, style: b.style, title: made.title, role: made.role, situation: made.situation, facts: JSON.stringify(made.facts), by: made.by, created_at: iso() }); made.questions.forEach(({ conceptId, q }, idx) => db.insert('case_questions', { case_id: id, question_id: insertQuestion(db, x.id, conceptId, q, 'case'), idx })); });
      lib.touch(x.id); return { id, switched: made.switched };
    })() }; w.work.catch(() => {}).finally(() => { w.done = true; }); writing.set(req.profile, w); return wait(req.profile);
  });
  app.get('/api/cases/writing', async (req) => wait(req.profile));
  app.get('/api/cases/:id', async (req) => { const c = own(req); return { ...brief(req, c), role: c.role, situation: c.situation, facts: JSON.parse(c.facts), by: c.by, ask: questions(c.id).map((q) => { const o: { correct: boolean }[] | null = q.options ? JSON.parse(q.options) : null; return { ...study.forAsking(q), choose: o ? o.filter((x) => x.correct).length : 0, last: last(req, q) ?? null }; }) }; });
  // The answers that were given stay in the history of their ideas; only the scenario stops being offered.
  app.delete('/api/cases/:id', async (req) => { const c = own(req); db.tx(() => { for (const q of questions(c.id)) { if (db.one('SELECT 1 x FROM attempts WHERE question_id=?', q.id)) db.run("UPDATE questions SET status='retired' WHERE id=?", q.id); else db.run('DELETE FROM questions WHERE id=?', q.id); } db.run('DELETE FROM cases WHERE id=?', c.id); }); lib.touch(c.document_id); return { ok: true }; });
}
