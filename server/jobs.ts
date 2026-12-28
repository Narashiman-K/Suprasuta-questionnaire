// Background work. Jobs live in the database and every finished step is saved, so closing the app loses nothing:
// a job continues from the first passage that is not yet mapped.
import { NoAiError } from './ai/router.ts';
import { newId, now, type Row } from './db.ts';
import { DocumentError, openDocument, toUnits, type Reader } from './docs/extract.ts';
import { mapUnits } from './learn/map.ts';
import { writeQuestions } from './learn/questions.ts';
import { levelsFor } from './learn/levels.ts';
import { similar, wordsOf } from './learn/text.ts';
import type { Library } from './library.ts';
import type { Study } from './study.ts';

export const FIRST_PAGES = 5;
const BATCH_WORDS = 900, FIRST_QUESTIONS = 6, PER_CALL = 3;

export class Jobs {
  s: Study; lib: Library; #timer: NodeJS.Timeout | null = null; #busy = false; #reader: { id: string; r: Reader } | null = null; #stopped = false;
  constructor(s: Study, lib: Library) { this.s = s; this.lib = lib; s.db.run("UPDATE jobs SET state='queued' WHERE state='running'"); }
  start() { this.#stopped = false; this.#timer ??= setInterval(() => void this.tick(), 700); }
  async stop() { this.#stopped = true; if (this.#timer) clearInterval(this.#timer); this.#timer = null; while (this.#busy) await new Promise((r) => setTimeout(r, 20)); await this.#closeReader(); }
  add(doc: string, type: 'scan' | 'process' | 'questions', payload: object, total = 0) {
    const seq = (this.s.db.one('SELECT max(seq) m FROM jobs')?.m ?? 0) + 1;
    const id = newId();
    this.s.db.insert('jobs', { id, document_id: doc, type, payload: JSON.stringify(payload), total, created_at: now(), seq });
    return id;
  }
  // Asks for questions once per concept and level, however often the study screen asks.
  wantQuestions(doc: string, concepts: string[], levels: number[]) {
    const open = this.s.db.all("SELECT payload FROM jobs WHERE document_id=? AND type='questions' AND state IN ('queued','running','waiting')", doc).map((j) => JSON.parse(j.payload));
    const todo = concepts.filter((c) => !open.some((p) => p.concepts.includes(c) && levels.every((l) => p.levels.includes(l))));
    if (todo.length) this.add(doc, 'questions', { concepts: todo, levels }, todo.length);
  }
  addPages(doc: string, from: number, to: number) { return this.add(doc, 'process', { from, to }, to - from + 1); }
  // "As I progress": when most of what is mapped has been attempted, the next few pages are prepared.
  continueIfReady(profile: string, docId: string) {
    const d = this.s.db.one('SELECT * FROM documents WHERE id=?', docId);
    if (!d?.auto_continue || this.s.db.one("SELECT 1 x FROM jobs WHERE document_id=? AND type='process' AND state IN ('queued','running','waiting','paused')", docId)) return;
    const st = [...this.s.states(profile, docId).values()];
    if (st.length && st.filter((m) => m.attempts).length / st.length < 0.7) return;
    const last = (this.s.db.one('SELECT max(page) m FROM pages_done WHERE document_id=?', docId)?.m ?? 0) as number;
    if (last < d.pages) this.addPages(docId, last + 1, Math.min(d.pages, last + FIRST_PAGES));
  }

  // Returns true if it did something. Tests call this directly instead of waiting for the timer.
  async tick(): Promise<boolean> {
    if (this.#busy || this.#stopped) return false;
    this.#busy = true;
    let job: Row | undefined;
    try {
      this.s.db.run("UPDATE jobs SET state='queued' WHERE state='waiting' AND retry_at>0 AND retry_at<=?", Date.now());
      job = this.s.db.one("SELECT j.*, d.profile_id, d.ai_mode, d.kind, d.file, d.folder, d.root, d.pages FROM jobs j JOIN documents d ON d.id=j.document_id WHERE j.state IN ('running','queued') ORDER BY CASE j.type WHEN 'scan' THEN 0 WHEN 'questions' THEN 1 ELSE 2 END, j.seq LIMIT 1");
      if (!job) { if (this.#reader) await this.#closeReader(); return false; }
      this.#set(job.id, { state: 'running' });
      const more = await (job.type === 'scan' ? this.#scan(job) : job.type === 'process' ? this.#process(job) : this.#questions(job));
      if (!more) this.#set(job.id, { state: 'done', message: null }, "AND state='running'");
      this.lib.touch(job.document_id);
      return true;
    } catch (e) {
      if (!job) { console.error('Background work failed:', (e as Error).message); return false; }
      if (e instanceof NoAiError) this.#set(job.id, { state: 'waiting', message: e.message, retry_at: e.none ? Date.now() + 60_000 : e.retryAt }, "AND state='running'");
      else {
        const tries = job.tries + 1, known = e instanceof DocumentError;
        if (!known) console.error('Background job error:', (e as Error).message);
        this.#set(job.id, { state: known || tries >= 3 ? 'failed' : 'queued', tries, message: known ? (e as Error).message : 'Something went wrong while processing. You can try again.' }, "AND state='running'");
        if (job.type === 'scan' && (known || tries >= 3)) this.s.db.run("UPDATE documents SET status='failed', error=? WHERE id=?", known ? (e as Error).message : 'This file could not be read.', job.document_id);
      }
      return true;
    } finally { this.#busy = false; }
  }
  #set(id: string, v: Record<string, any>, and = '') { this.s.db.run(`UPDATE jobs SET ${Object.keys(v).map((k) => `${k}=?`).join(',')} WHERE id=? ${and}`, ...Object.values(v), id); }
  async #open(job: Row) {
    if (this.#reader?.id !== job.document_id) { await this.#closeReader(); await this.lib.near(this.lib.fileOf(job)); this.#reader = { id: job.document_id, r: await openDocument(this.lib.fileOf(job), job.kind) }; }
    return this.#reader!.r;
  }
  // Lets go of the file so it can be deleted (Windows refuses to delete an open file).
  async release(doc: string) { while (this.#busy && this.#reader?.id === doc) await new Promise((r) => setTimeout(r, 50)); if (this.#reader?.id === doc) await this.#closeReader(); }
  async #closeReader() { const r = this.#reader; this.#reader = null; await r?.r.close().catch(() => {}); }

  // Maps the structure of the whole book. This is done on the computer and uses no AI, whatever the size.
  async #scan(job: Row) {
    this.#set(job.id, { message: 'Reading the structure of the whole document' });
    const r = await this.#open(job), db = this.s.db;
    db.tx(() => {
      db.run('DELETE FROM sections WHERE document_id=?', job.document_id);
      r.outline.forEach((o, i) => {
        const next = r.outline.slice(i + 1).find((n) => n.level <= o.level);
        db.insert('sections', { id: newId(), document_id: job.document_id, idx: i, level: o.level, title: o.title, page_from: o.page, page_to: Math.max(o.page, next ? (next.page > o.page ? next.page - 1 : o.page) : r.pages) });
      });
      db.run("UPDATE documents SET pages=?, paged=?, status='ready' WHERE id=?", r.pages, r.paged ? 1 : 0, job.document_id);
      const to = Math.min(FIRST_PAGES, r.pages);
      this.add(job.document_id, 'process', { from: 1, to }, to);
    });
    return false;
  }

  async #process(job: Row): Promise<boolean> {
    const { from, to } = JSON.parse(job.payload), db = this.s.db, doc = job.document_id;
    const done = new Set(db.all('SELECT page FROM pages_done WHERE document_id=? AND page BETWEEN ? AND ?', doc, from, to).map((r) => r.page));
    const ready = () => db.all("SELECT * FROM units WHERE document_id=? AND state='ready' AND page BETWEEN ? AND ? ORDER BY page, idx", doc, from, to);
    let waiting = ready();
    // 1. Read pages until there is enough text for one AI request.
    const r = done.size < to - from + 1 ? await this.#open(job) : null;
    for (let p = from; r && p <= to && waiting.reduce((n, u) => n + wordsOf(u.text).length, 0) < BATCH_WORDS; p++) {
      if (done.has(p)) continue;
      const { blocks, images } = await r.page(p);
      const before = db.one('SELECT heading FROM units WHERE document_id=? AND page<? ORDER BY page DESC, idx DESC LIMIT 1', doc, p)?.heading ?? '';
      const { units } = toUnits(blocks, before);
      const words = blocks.reduce((n, b) => n + wordsOf(b.text).length, 0);
      db.tx(() => {
        units.forEach((u, i) => db.insert('units', { id: newId(), document_id: doc, page: p, idx: i, heading: u.heading, text: u.text, state: u.state, reason: u.reason }));
        db.insert('pages_done', { document_id: doc, page: p, words, note: words < 15 && images ? 'This page is a picture or scan. It needs text recognition, which is not built yet.' : null });
      });
      done.add(p); waiting = ready();
    }
    if (!waiting.length) {
      this.#set(job.id, { done: done.size });
      if (done.size < to - from + 1) return true;
      this.#prepareFirst(job, from, to);
      return false;
    }
    // 2. Map one batch, check nothing was lost, and save.
    const batch: Row[] = [];
    for (const u of waiting) { if (batch.length && batch.reduce((n, x) => n + wordsOf(x.text).length, 0) + wordsOf(u.text).length > BATCH_WORDS * 1.3) break; batch.push(u); }
    this.#set(job.id, { message: `Finding concepts on page${batch[0].page === batch.at(-1)!.page ? '' : 's'} ${batch[0].page}${batch[0].page === batch.at(-1)!.page ? '' : ` to ${batch.at(-1)!.page}`}` });
    const useAi = job.ai_mode !== 'builtin' && await this.s.useAi(job.profile_id, job.ai_mode);
    if (job.ai_mode === 'private' && !useAi) throw new NoAiError('Private mode needs Ollama running on this computer. Start Ollama, or switch this document to the built-in engine.', 0, true);
    const m = await mapUnits(this.s.router, job.profile_id, job.ai_mode, batch.map((u) => ({ id: u.id, heading: u.heading, text: u.text })), useAi);
    if (!db.one('SELECT 1 x FROM documents WHERE id=?', doc)) return false; // deleted while the AI was working
    db.tx(() => {
      const have = db.all('SELECT id, name, statement FROM concepts WHERE document_id=?', doc);
      let idx = (db.one('SELECT max(idx) m FROM concepts WHERE document_id=?', doc)?.m ?? 0) as number;
      const pageOf = new Map(batch.map((u) => [u.id, u.page as number])), orderOf = new Map(batch.map((u, i) => [u.id, i]));
      m.concepts.sort((a, b) => orderOf.get(a.units[0])! - orderOf.get(b.units[0])!);
      for (const c of m.concepts) {
        // The same idea met again later in the book strengthens the existing concept instead of duplicating it.
        const same = have.find((h) => similar(h.statement, c.statement) > 0.8);
        const id = same?.id ?? newId();
        if (!same) { db.insert('concepts', { id, document_id: doc, idx: ++idx, name: c.name, statement: c.statement, kind: c.kind, importance: c.importance, page: Math.min(...c.units.map((u) => pageOf.get(u)!)), origin: c.origin, flag: c.flag, flag_note: c.flagNote }); have.push({ id, name: c.name, statement: c.statement }); }
        for (const u of c.units) db.run('INSERT OR IGNORE INTO concept_units VALUES(?,?)', id, u);
      }
      for (const u of batch) db.run("UPDATE units SET state='mapped' WHERE id=?", u.id);
    });
    const left = new Set(ready().map((u) => u.page));
    this.#set(job.id, { done: [...done].filter((p) => p >= from && p <= to && !left.has(p)).length, message: m.switched ? `Switched AI (${m.switched})` : null, tries: 0 });
    return true;
  }
  #prepareFirst(job: Row, from: number, to: number) {
    const cs = this.s.db.all("SELECT id FROM concepts c WHERE document_id=? AND page BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM questions q WHERE q.concept_id=c.id) ORDER BY idx LIMIT ?", job.document_id, from, to, FIRST_QUESTIONS).map((r) => r.id);
    if (cs.length) this.wantQuestions(job.document_id, cs, levelsFor('adaptive'));
  }

  async #questions(job: Row): Promise<boolean> {
    const p = JSON.parse(job.payload) as { concepts: string[]; levels: number[]; rounds?: Record<string, number> }, db = this.s.db;
    const todo = p.concepts.map((id) => {
      const c = db.one('SELECT * FROM concepts WHERE id=?', id);
      const have = new Set(db.all("SELECT level FROM questions WHERE concept_id=? AND status='active'", id).map((r) => r.level));
      return c ? { id, name: c.name, statement: c.statement, source: this.s.sourceText(id), levels: p.levels.filter((l) => !have.has(l)) } : null;
    }).filter((t) => t && t.levels.length) as any[];
    this.#set(job.id, { total: p.concepts.length, done: p.concepts.length - todo.length, message: 'Writing questions' });
    if (!todo.length) return false;
    // Concepts the AI has already failed on are asked one at a time; only after three rounds does the built-in engine step in.
    const rounds = p.rounds ?? {}, hard = todo.find((t) => rounds[t.id]);
    const batch = hard ? [hard] : todo.slice(0, p.levels.length > 4 ? 1 : PER_CALL);
    const existing = db.all("SELECT prompt FROM questions WHERE document_id=?", job.document_id).map((r) => r.prompt);
    const others = db.all('SELECT statement FROM concepts WHERE document_id=? ORDER BY random() LIMIT 12', job.document_id).map((r) => r.statement);
    const useAi = job.ai_mode !== 'builtin' && await this.s.useAi(job.profile_id, job.ai_mode);
    if (job.ai_mode === 'private' && !useAi) throw new NoAiError('Private mode needs Ollama running on this computer.', 0, true);
    const r = await writeQuestions(this.s.router, job.profile_id, job.ai_mode, batch, existing, others, useAi, (rounds[batch[0].id] ?? 0) >= 2);
    db.tx(() => { for (const x of r.questions) if (db.one('SELECT 1 x FROM concepts WHERE id=?', x.conceptId)) insertQuestion(db, job.document_id, x.conceptId, x.q, x.origin); });
    this.#set(job.id, { done: p.concepts.length - todo.length + (r.missing ? 0 : batch.length), tries: 0, message: r.switched ? `Switched AI (${r.switched})` : null });
    if (r.missing) { for (const t of batch) rounds[t.id] = (rounds[t.id] ?? 0) + 1; this.#set(job.id, { payload: JSON.stringify({ ...p, rounds }) }); }
    return todo.length > batch.length || r.missing;
  }
}
export function insertQuestion(db: Study['db'], doc: string, concept: string, q: import('./learn/types.ts').NewQuestion, origin: string, parent: string | null = null) {
  const id = newId();
  db.insert('questions', { id, document_id: doc, concept_id: concept, level: q.level, prompt: q.prompt, reference: q.reference, points: JSON.stringify(q.points), hints: JSON.stringify(q.hints), options: q.options ? JSON.stringify(q.options) : null, recommended: q.recommended, origin, parent_id: parent, created_at: now() });
  return id;
}
