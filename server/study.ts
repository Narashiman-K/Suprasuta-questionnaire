// Reads and writes learning data. Every query is limited to one profile through ownDoc / ownConcept / ownQuestion.
import { Db, newId, now, type Row } from './db.ts';
import type { AiMode, Router } from './ai/router.ts';
import { levelsFor, WEIGHTS, type Difficulty } from './learn/levels.ts';
import { DEPTH, GOOD, mastery, proves, type Attempt, type Mastery } from './learn/mastery.ts';
import { rate, review } from './learn/schedule.ts';
import { similar } from './learn/text.ts';
import type { Marking, Option } from './learn/types.ts';

export class NotFound extends Error {}
export type Pick = { doc?: string; difficulty: Difficulty; scope: 'new' | 'review' | 'gaps' | 'concept' | 'again'; concept?: string; /** Only these ideas, for practising one objective of an exam. */ among?: string[]; which?: Which; exclude: string[]; /** Also count how many ideas have a question ready. */ count?: boolean };
export type Which = 'all' | 'hard' | 'unanswered' | 'bookmarked';

export class Study {
  db: Db; router: Router; clock = () => Date.now();
  constructor(db: Db, router: Router) { this.db = db; this.router = router; }
  ownDoc(p: string, id: string) { const d = this.db.one('SELECT * FROM documents WHERE id=? AND profile_id=?', id, p); if (!d) throw new NotFound('Document not found.'); return d; }
  ownConcept(p: string, id: string) { const c = this.db.one('SELECT c.*, d.title doc_title, d.ai_mode FROM concepts c JOIN documents d ON d.id=c.document_id WHERE c.id=? AND d.profile_id=?', id, p); if (!c) throw new NotFound('Concept not found.'); return c; }
  ownQuestion(p: string, id: string) {
    const q = this.db.one('SELECT q.*, d.ai_mode, d.title doc_title, c.name concept, c.statement, c.page, c.flag, c.flag_note, d.edition_choice FROM questions q JOIN documents d ON d.id=q.document_id JOIN concepts c ON c.id=q.concept_id WHERE q.id=? AND d.profile_id=?', id, p);
    if (!q) throw new NotFound('Question not found.'); return q;
  }
  source(concept: string) { return this.db.all('SELECT u.id, u.page, u.heading, u.text FROM concept_units cu JOIN units u ON u.id=cu.unit_id WHERE cu.concept_id=? ORDER BY u.page, u.idx', concept); }
  /** The whole question as an examiner needs it. A question of a scenario makes no sense without its situation. */
  asked(q: Row) { const c = q.origin === 'case' ? this.db.one('SELECT c.role, c.situation, c.facts FROM case_questions cq JOIN cases c ON c.id=cq.case_id WHERE cq.question_id=?', q.id) : null; return c ? `Situation: ${c.role ? `You are ${c.role}. ` : ''}${c.situation}\n${(JSON.parse(c.facts) as string[]).map((f) => `- ${f}`).join('\n')}\n\nQuestion: ${q.prompt}` : q.prompt as string; }
  sourceText(concept: string) { return this.source(concept).map((u) => u.text).join('\n').slice(0, 5000); }

  states(profile: string, doc?: string): Map<string, Mastery> {
    const where = doc ? 'AND d.id=?' : '', p = doc ? [profile, doc] : [profile];
    const by = new Map<string, Attempt[]>();
    for (const a of this.db.all(`SELECT a.* FROM attempts a JOIN documents d ON d.id=a.document_id WHERE d.profile_id=? ${where} ORDER BY a.at`, ...p)) { const l = by.get(a.concept_id) ?? []; l.push(a as Attempt); by.set(a.concept_id, l); }
    const out = new Map<string, Mastery>();
    for (const c of this.db.all(`SELECT c.id, s.due FROM concepts c JOIN documents d ON d.id=c.document_id LEFT JOIN schedule s ON s.concept_id=c.id WHERE d.profile_id=? ${where}`, ...p)) out.set(c.id, mastery(by.get(c.id) ?? [], c.due ?? null, this.clock()));
    return out;
  }

  // Coverage, performance and mastery are returned as three separate things on purpose.
  summary(profile: string, doc?: string) {
    const st = this.states(profile, doc);
    const where = doc ? 'AND d.id=?' : '', p = doc ? [profile, doc] : [profile];
    const units = this.db.all(`SELECT u.state, count(*) n FROM units u JOIN documents d ON d.id=u.document_id WHERE d.profile_id=? ${where} GROUP BY u.state`, ...p);
    const u = Object.fromEntries(units.map((r) => [r.state, r.n as number]));
    const withQ = this.db.one(`SELECT count(DISTINCT q.concept_id) n FROM questions q JOIN documents d ON d.id=q.document_id WHERE d.profile_id=? ${where} AND q.status='active'`, ...p)!.n as number;
    const pages = this.db.one(`SELECT coalesce(sum(d.pages),0) total, (SELECT count(*) FROM pages_done x JOIN documents d ON d.id=x.document_id WHERE d.profile_id=? ${where}) done FROM documents d WHERE d.profile_id=? ${where}`, ...p, ...p)!;
    const list = [...st.values()], c = (s: Mastery['state']) => list.filter((m) => m.state === s).length;
    const attempts = this.db.all(`SELECT a.score, a.category, a.felt FROM attempts a JOIN documents d ON d.id=a.document_id WHERE d.profile_id=? ${where}`, ...p);
    const scored = attempts.filter((a) => a.score !== null), felt = attempts.filter((a) => a.felt && a.category !== 'insufficient');
    const sure = felt.filter((a) => a.felt >= 3);
    return {
      coverage: { pages: pages.total, pagesProcessed: pages.done, passages: (u.mapped ?? 0) + (u.ready ?? 0), passagesMapped: u.mapped ?? 0, notAssessable: u.not_assessable ?? 0, concepts: list.length, withQuestions: withQ, attempted: list.filter((m) => m.attempts).length },
      performance: { answers: attempts.length, average: scored.length ? Math.round(scored.reduce((s, a) => s + a.score, 0) / scored.length) : null, sureAnswers: sure.length, sureAndRight: sure.filter((a) => a.category === 'full' || a.category === 'mostly').length },
      mastery: { recognises: list.filter((m) => m.depth === 1).length, recalls: list.filter((m) => m.depth === 2).length, understands: list.filter((m) => m.depth === 3).length, applies: list.filter((m) => m.depth === 4).length, retained: c('mastered'), revise: c('revise'), learning: c('learning'), understood: c('understood'), unattempted: c('unattempted') },
    };
  }

  concepts(profile: string, doc: string) {
    const st = this.states(profile, doc);
    const qs = new Map(this.db.all("SELECT concept_id, count(*) n FROM questions WHERE document_id=? AND status='active' AND origin NOT IN ('teach','case','exam') GROUP BY concept_id", doc).map((r) => [r.concept_id, r.n]));
    const miss = this.db.all('SELECT m.* FROM misconceptions m JOIN concepts c ON c.id=m.concept_id WHERE c.document_id=? AND m.resolved=0', doc);
    return this.db.all('SELECT c.*, s.due FROM concepts c LEFT JOIN schedule s ON s.concept_id=c.id WHERE c.document_id=? ORDER BY c.idx', doc).map((c) => ({ id: c.id, name: c.name, statement: c.statement, kind: c.kind, importance: c.importance, page: c.page, origin: c.origin, flag: c.flag, flagNote: c.flag_note, due: c.due, questions: qs.get(c.id) ?? 0, beliefs: miss.filter((m) => m.concept_id === c.id).map((m) => ({ id: m.id, belief: m.belief, times: m.times })), mastery: st.get(c.id)! }));
  }

  // Colour of every page for the coverage map. The weakest concept on a page decides, so a page never looks better than it is.
  pageMap(profile: string, doc: string) {
    const st = this.states(profile, doc), rank = ['revise', 'learning', 'unattempted', 'understood', 'mastered'];
    const pages = new Map<number, string>();
    for (const p of this.db.all('SELECT page, words, note FROM pages_done WHERE document_id=?', doc)) pages.set(p.page, p.note ? 'unreadable' : 'nothing');
    const qs = new Set(this.db.all("SELECT DISTINCT concept_id id FROM questions WHERE document_id=? AND status='active'", doc).map((r) => r.id));
    const by = new Map<number, string[]>();
    for (const r of this.db.all('SELECT DISTINCT u.page, cu.concept_id id FROM concept_units cu JOIN units u ON u.id=cu.unit_id WHERE u.document_id=?', doc)) by.set(r.page, [...(by.get(r.page) ?? []), r.id]);
    for (const [page, ids] of by) {
      const states = ids.map((i) => st.get(i)!.state).sort((a, b) => rank.indexOf(a) - rank.indexOf(b));
      const some = ids.some((i) => st.get(i)!.attempts);
      pages.set(page, states[0] === 'revise' ? 'revise' : !some ? (ids.some((i) => qs.has(i)) ? 'questions' : 'mapped') : states[0] === 'learning' || states[0] === 'unattempted' ? 'partial' : states[0]);
    }
    for (const r of this.db.all("SELECT DISTINCT page FROM units WHERE document_id=? AND state='ready'", doc)) pages.set(r.page, 'processing');
    return Object.fromEntries(pages);
  }

  // Going through saved questions again. Nothing is ever written or requested here, so asking costs no AI tokens.
  savedSet(profile: string, doc: string | undefined, which: Which = 'all', levels: number[] | null = null): Row[] {
    const rows = this.db.all(`SELECT q.*, c.idx cidx, d.created_at dat, (SELECT max(at) FROM attempts a WHERE a.question_id=q.id AND a.profile_id=d.profile_id) last,
      (SELECT category FROM attempts a WHERE a.question_id=q.id AND a.profile_id=d.profile_id ORDER BY at DESC LIMIT 1) cat, (SELECT revealed FROM attempts a WHERE a.question_id=q.id AND a.profile_id=d.profile_id ORDER BY at DESC LIMIT 1) seen
      FROM questions q JOIN concepts c ON c.id=q.concept_id JOIN documents d ON d.id=q.document_id WHERE d.profile_id=? ${doc ? 'AND d.id=?' : ''} AND q.status='active' AND q.origin NOT IN ('tutor','teach','case','exam')`, ...(doc ? [profile, doc] : [profile]));
    return rows.filter((q) => (!levels || levels.includes(q.level)) && (which === 'all' || (which === 'bookmarked' ? q.bookmarked : which === 'unanswered' ? !q.last : q.last && (q.seen || !GOOD.has(q.cat)))));
  }
  #again(profile: string, o: Pick) {
    const set = this.savedSet(profile, o.doc, o.which, o.difficulty === 'adaptive' ? null : levelsFor(o.difficulty)), done = new Set(o.exclude), left = set.filter((q) => !done.has(q.id));
    // One question per concept in turn, longest unseen first, so the same idea is not asked twice in a row.
    const asked = new Map<string, number>(); for (const q of set) if (done.has(q.id)) asked.set(q.concept_id, (asked.get(q.concept_id) ?? 0) + 1);
    left.sort((a, b) => (asked.get(a.concept_id) ?? 0) - (asked.get(b.concept_id) ?? 0) || (a.last ?? '').localeCompare(b.last ?? '') || a.dat.localeCompare(b.dat) || a.cidx - b.cidx || a.level - b.level);
    return { question: left[0] ?? null, need: null, left: left.length, reason: left.length ? '' : done.size ? 'You have been through every saved question in this set.' : 'There are no saved questions in this set.' };
  }

  // Picks the next question: one concept at a time, spread across concepts, at the level the learner chose.
  /** How many ideas that are due have a question waiting, at the depth they have reached. */
  waiting(profile: string) { return this.next(profile, { scope: 'review', difficulty: 'adaptive', exclude: [], count: true }).ready; }
  next(profile: string, o: Pick): { question: Row | null; need: { doc: string; concepts: string[]; levels: number[] } | null; left: number; reason: string; /** With `count`: how many ideas have a question ready. */ ready: number } {
    if (o.scope === 'again') return { ...this.#again(profile, o), ready: 0 };
    const st = this.states(profile, o.doc), nowIso = new Date(this.clock()).toISOString();
    let cs = this.db.all(`SELECT c.id, c.document_id, c.idx, c.importance, d.coverage_mode, s.due FROM concepts c JOIN documents d ON d.id=c.document_id LEFT JOIN schedule s ON s.concept_id=c.id WHERE d.profile_id=? ${o.doc ? 'AND d.id=?' : ''} ORDER BY d.created_at, c.idx`, ...(o.doc ? [profile, o.doc] : [profile]));
    if (o.scope === 'concept') { const only = new Set(o.among ?? [o.concept]); cs = cs.filter((c) => only.has(c.id)); }
    if (o.scope === 'review') cs = cs.filter((c) => c.due && c.due <= nowIso).sort((a, b) => a.due.localeCompare(b.due));
    if (o.scope === 'gaps') cs = cs.filter((c) => { const m = st.get(c.id)!; return m.attempts && m.depth < 3 || m.state === 'revise'; });
    if (o.scope === 'new') cs = cs.filter((c) => c.coverage_mode === 'exhaustive' || c.importance > 1);
    if (o.scope === 'new' && cs.some((c) => c.coverage_mode === 'prioritised')) cs.sort((a, b) => (a.coverage_mode === 'prioritised' ? b.importance - a.importance : 0));
    const doneNow = new Set(o.exclude);
    const asked = new Map<string, number>();
    for (const id of o.exclude) { const c = this.db.one('SELECT concept_id FROM questions WHERE id=?', id)?.concept_id; if (c) asked.set(c, (asked.get(c) ?? 0) + 1); }
    const good = new Map<string, Set<number>>(), last = new Map<string, string>();
    for (const a of this.db.all('SELECT question_id, concept_id, level, category, revealed, at FROM attempts WHERE profile_id=?', profile)) { last.set(a.question_id, a.at); if ((a.category === 'full' || a.category === 'mostly') && !a.revealed) { if (!good.has(a.concept_id)) good.set(a.concept_id, new Set()); good.get(a.concept_id)!.add(a.level); } }
    const wanted = cs.map((c) => {
      const m = st.get(c.id)!;
      let levels = o.difficulty === 'adaptive' && m.state === 'revise' && m.depth < 3 ? [1, 2, 3] : levelsFor(o.difficulty, m.depth);
      // Revision tests the deepest thing already shown, so easy questions cannot stand in for lasting understanding.
      if (o.scope === 'review' && o.difficulty === 'adaptive') levels = m.depth >= 4 ? [4, 5, 7, 8] : m.depth === 3 ? [3, 4, 7] : [2, 3];
      if (o.scope === 'new') levels = levels.filter((l) => !good.get(c.id)?.has(l));
      return { c, levels, n: asked.get(c.id) ?? 0 };
    }).filter((w) => w.levels.length && (o.scope !== 'review' || !w.n));
    wanted.sort((a, b) => a.n - b.n);
    const skipped = new Set(this.db.all('SELECT question_id id FROM skips WHERE profile_id=?', profile).map((r) => r.id));
    const need: { doc: string; id: string; levels: number[] }[] = [];
    let pick: Row | null = null, ready = 0;
    for (const w of wanted) {
      const qs = this.db.all("SELECT * FROM questions WHERE concept_id=? AND status='active' AND origin NOT IN ('teach','case','exam') ORDER BY level, created_at", w.c.id); // a teaching conversation and a scenario have their own places
      const missing = w.levels.filter((l) => !qs.some((q) => q.level === l));
      if (missing.length && need.length < 6) need.push({ doc: w.c.document_id, id: w.c.id, levels: missing });
      if (pick && !o.count) { if (need.length >= 6) break; continue; }
      const ok = qs.filter((q) => w.levels.includes(q.level) && !doneNow.has(q.id) && !skipped.has(q.id) && q.origin !== 'tutor').sort((a, b) => (last.get(a.id) ?? '').localeCompare(last.get(b.id) ?? '') || a.level - b.level);
      if (ok[0]) { pick ??= ok[0]; ready++; }
    }
    const doc = need[0]?.doc, mine = need.filter((n) => n.doc === doc);
    const reason = pick ? '' : !cs.length ? { new: 'No concepts are mapped yet.', review: 'Nothing is due for revision.', gaps: 'No weak concepts found so far.', concept: 'This concept was not found.' }[o.scope as 'new'] : wanted.length ? 'More questions are being written.' : o.scope === 'new' ? 'You have answered every mapped concept at this level. Try a harder level, or process more pages.' : 'Finished for now.';
    return { question: pick, need: doc ? { doc, concepts: mine.map((n) => n.id), levels: [...new Set(mine.flatMap((n) => n.levels))].sort() } : null, left: wanted.length, reason, ready };
  }

  // What the browser may see before an answer: never the reference, the points, which option is right, or the hint texts.
  forAsking(q: Row) {
    const o: Option[] | null = q.options ? JSON.parse(q.options) : null;
    const c = this.db.one('SELECT c.name, c.page, c.flag, c.flag_note, d.title, d.id did, d.edition_choice FROM concepts c JOIN documents d ON d.id=c.document_id WHERE c.id=?', q.concept_id)!;
    const order = o ? shuffle(o.map((_, i) => i)) : null;
    return { id: q.id, prompt: q.prompt, level: q.level, recommended: q.recommended, conceptId: q.concept_id, page: c.page, document: c.title, documentId: c.did, choices: o && order ? order.map((i) => ({ key: i, text: o[i].text })) : null, hints: JSON.parse(q.hints).length, bookmarked: !!q.bookmarked, origin: q.origin, edited: !!q.edited, flag: c.flag && c.edition_choice !== 'follow' ? { kind: c.flag, note: c.flag_note } : null };
  }

  record(profile: string, q: Row, a: { mode: 'written' | 'mcq' | 'voice'; answer: string; felt: number | null; hints: number; revealed: boolean }, m: Marking) {
    const id = newId(), at = new Date(this.clock()).toISOString();
    const level = m.copied ? Math.min(q.level, 2) : q.level; // wording lifted from the book proves recall at most
    this.db.tx(() => {
      this.db.insert('attempts', { id, profile_id: profile, question_id: q.id, concept_id: q.concept_id, document_id: q.document_id, level, mode: a.mode, answer: a.answer, felt: a.felt, hints: a.hints, revealed: a.revealed ? 1 : 0, score: m.score, category: m.category, certainty: m.certainty, marker: m.by, result: JSON.stringify(m), at });
      const grade = m.certainty === 'low' && !a.revealed ? null : rate(m.category, a.hints, a.revealed, a.felt);
      if (grade) this.#schedule(q.concept_id, grade);
      for (const belief of m.misconceptions) {
        const same = this.db.all('SELECT id, belief FROM misconceptions WHERE concept_id=?', q.concept_id).find((x) => similar(x.belief, belief) > 0.5);
        if (same) this.db.run('UPDATE misconceptions SET times=times+1, resolved=0, last_at=? WHERE id=?', at, same.id);
        else this.db.insert('misconceptions', { id: newId(), concept_id: q.concept_id, belief, last_at: at });
      }
      const proof = proves({ at, level, mode: a.mode, category: m.category, score: m.score, certainty: m.certainty, marker: m.by, hints: a.hints, revealed: a.revealed ? 1 : 0, felt: a.felt });
      if (proof >= 3) this.db.run('UPDATE misconceptions SET resolved=1 WHERE concept_id=?', q.concept_id);
      if (m.bookNote) this.db.run("UPDATE concepts SET flag=coalesce(flag,'doubtful'), flag_note=coalesce(flag_note,?) WHERE id=?", m.bookNote, q.concept_id);
      this.db.run('DELETE FROM skips WHERE profile_id=? AND question_id=?', profile, q.id);
    });
    return id;
  }
  #schedule(concept: string, grade: any) {
    const s = this.db.one('SELECT card FROM schedule WHERE concept_id=?', concept);
    const r = review(s?.card ?? null, grade, new Date(this.clock()));
    this.db.run('INSERT INTO schedule(concept_id,card,due) VALUES(?,?,?) ON CONFLICT(concept_id) DO UPDATE SET card=excluded.card, due=excluded.due', concept, r.card, r.due);
  }
  // A disputed answer may change the mark, so the schedule is rebuilt from the full history rather than patched.
  rebuildSchedule(concept: string) {
    let card: string | null = null, due = '';
    for (const a of this.db.all('SELECT * FROM attempts WHERE concept_id=? ORDER BY at', concept)) { const g = a.certainty === 'low' && !a.revealed ? null : rate(a.category, a.hints, !!a.revealed, a.felt); if (g) { const r = review(card, g, new Date(a.at)); card = r.card; due = r.due; } }
    if (card) this.db.run('INSERT INTO schedule(concept_id,card,due) VALUES(?,?,?) ON CONFLICT(concept_id) DO UPDATE SET card=excluded.card, due=excluded.due', concept, card, due); else this.db.run('DELETE FROM schedule WHERE concept_id=?', concept);
  }
  weights(profile: string) { return { ...WEIGHTS, ...this.router.setting(profile, 'weights', {}) }; }
  async useAi(profile: string, mode: AiMode) { return this.router.hasAi(profile, mode); }
  evidence(concept: string) {
    return this.db.all('SELECT a.*, q.prompt FROM attempts a JOIN questions q ON q.id=a.question_id WHERE a.concept_id=? ORDER BY a.at DESC', concept).map((a) => ({ id: a.id, at: a.at, level: a.level, mode: a.mode, prompt: a.prompt, answer: a.answer, score: a.score, category: a.category, certainty: a.certainty, by: a.marker, disputed: !!a.disputed, revealed: !!a.revealed, hints: a.hints, felt: a.felt, proves: DEPTH[proves(a as Attempt)] === 'Not attempted' ? null : DEPTH[proves(a as Attempt)] }));
  }
}
function shuffle<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
