// The first minutes of a new person: what they are here for, and a short lesson of our own that works without a book, an AI key or a download.
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SAMPLE_CASE, SAMPLE_LESSON } from '../shared/sample.ts';
import { newId, now } from './db.ts';
import { insertQuestion } from './jobs.ts';
import type { NewQuestion } from './learn/types.ts';
import type { Library } from './library.ts';
import type { Study } from './study.ts';
type Ask = { prompt: string; reference: string; points: string[]; hint: string; right?: [string, string][]; wrong?: [string, string][] };
/** The right answers never stand in the same place: their place follows from the words, so every device shows the same order. */
const question = (level: number, a: Ask): NewQuestion => { const all = [...(a.right ?? []).map(([text, why]) => ({ text, why, correct: true })), ...(a.wrong ?? []).map(([text, why]) => ({ text, why, correct: false }))], key = (t: string) => createHash('sha256').update(a.prompt + t).digest('hex'); return { level, prompt: a.prompt, reference: a.reference, points: a.points, hints: [a.hint], options: all.length ? all.sort((x, y) => key(x.text).localeCompare(key(y.text))) : null, recommended: all.length ? 'mcq' : 'written' }; };
export const lessonText = () => `# ${SAMPLE_LESSON.title}\n\n${SAMPLE_LESSON.ideas.map((i) => `## ${i.name}\n\n${i.text}`).join('\n\n')}\n`;
export function welcomeRoutes(app: FastifyInstance, d: { study: Study; lib: Library; files: string }) {
  const { study, lib, files } = d, db = study.db, busy = new Set<string>();
  app.post('/api/documents/sample', async (req) => {
    const text = lessonText(), hash = createHash('sha256').update(text).digest('hex'), have = lib.mine(req.profile, hash); if (have) return { id: have }; if (busy.has(req.profile)) return { id: null }; busy.add(req.profile);
    const id = newId(), tmp = path.join(files, `${id}.md`); try {
      await writeFile(tmp, text, { flag: 'wx' }); const at = await lib.adopt(tmp, SAMPLE_LESSON.title, `${SAMPLE_LESSON.title}.md`, lib.chosen(req.profile));
      db.tx(() => {
        db.insert('documents', { id, profile_id: req.profile, title: SAMPLE_LESSON.title, kind: 'md', ...at, hash, bytes: Buffer.byteLength(text), pages: 1, paged: 0, ai_mode: 'cloud', status: 'ready', created_at: now() }); db.insert('pages_done', { document_id: id, page: 1, words: text.split(/\s+/).length, note: null });
        const ideas = SAMPLE_LESSON.ideas.map((x, idx) => { const c = newId(), u = newId(); db.insert('sections', { id: newId(), document_id: id, idx, level: 2, title: x.name, page_from: 1, page_to: 1 }); db.insert('units', { id: u, document_id: id, page: 1, idx, heading: x.name, text: x.text, state: 'mapped' }); db.insert('concepts', { id: c, document_id: id, idx, name: x.name, statement: x.text, kind: 'idea', importance: 3, page: 1, origin: 'sample' }); db.insert('concept_units', { concept_id: c, unit_id: u }); for (const q of x.ask) insertQuestion(db, id, c, question(q.level, q), 'sample'); return c; });
        const k = newId(); db.insert('cases', { id: k, document_id: id, style: 'exam', title: SAMPLE_CASE.title, role: SAMPLE_CASE.role, situation: SAMPLE_CASE.situation, facts: JSON.stringify(SAMPLE_CASE.facts), by: '', created_at: now() }); SAMPLE_CASE.ask.forEach((q, idx) => db.insert('case_questions', { case_id: k, question_id: insertQuestion(db, id, ideas[q.idea], question(8, q), 'case'), idx }));
      });
    } finally { busy.delete(req.profile); await rm(tmp, { force: true }).catch(() => {}); }
    lib.touch(id); return { id };
  });
}
