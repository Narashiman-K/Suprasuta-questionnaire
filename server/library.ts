// The visible library: one folder per book or pasted topic inside "QnA-Built-by-apps".
//   <original file>            exactly what was added
//   Questions and answers.md   everything the app wrote, to read or print
//   My answers.md              what the learner answered, and the marks
//   qna.json, progress.json    the same in full, so the app can bring a book back without using any AI
// The database stays the working copy; these files are rewritten shortly after anything changes.
import { createHash } from 'node:crypto';
import { chmodSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { copyFile, cp, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { newId, now, type Db, type Row } from './db.ts';
import { LEVELS } from './learn/levels.ts';

const s = z.string(), n = z.number(), ns = s.nullish().transform((x) => x ?? null), nn = n.nullish().transform((x) => x ?? null);
const jsonText = s.refine((x) => { try { JSON.parse(x); return true; } catch { return false; } });
const T = {
  sections: z.object({ idx: n, level: n, title: s, page_from: n, page_to: n }),
  units: z.object({ id: s, page: n, idx: n, heading: ns, text: s, state: z.enum(['ready', 'mapped', 'not_assessable']), reason: ns }),
  pages_done: z.object({ page: n, words: nn, note: ns }),
  concepts: z.object({ id: s, idx: n, name: s, statement: s, kind: ns, importance: n, page: nn, origin: s, flag: ns, flag_note: ns }),
  concept_units: z.object({ concept_id: s, unit_id: s }),
  cases: z.object({ id: s, style: s, title: s, role: s, situation: s, facts: jsonText, by: s, created_at: s, questions: z.array(s) }),
  questions: z.object({ id: s, concept_id: s, level: n.int().min(1).max(8), prompt: s, reference: s, points: jsonText, hints: jsonText, options: jsonText.nullish().transform((x) => x ?? null), recommended: z.enum(['written', 'mcq']), origin: s, parent_id: ns, status: s, edited: n, bookmarked: n, note: ns, created_at: s }),
};
const Pack = z.object({ app: z.literal('Suprasuta Questionnaire'), version: z.literal(1), owner: s, title: s, kind: z.enum(['pdf', 'docx', 'epub', 'txt', 'md']), file: s, hash: s, bytes: n, pages: n, paged: n, ai_mode: z.enum(['cloud', 'private', 'builtin']), coverage_mode: z.enum(['exhaustive', 'prioritised']), edition_choice: ns, status: s, created_at: s,
  sections: z.array(T.sections), units: z.array(T.units), pages_done: z.array(T.pages_done), concepts: z.array(T.concepts), concept_units: z.array(T.concept_units), questions: z.array(T.questions), cases: z.array(T.cases).default([]) });
const Progress = z.object({ owner: s, attempts: z.array(z.object({ question_id: s, concept_id: s, level: n, mode: s, answer: s, felt: nn, hints: n, revealed: n, score: nn, category: s, certainty: s, marker: s, result: jsonText, disputed: n, at: s })), schedule: z.array(z.object({ concept_id: s, card: jsonText, due: s })), misconceptions: z.array(z.object({ concept_id: s, belief: s, times: n, resolved: n, last_at: s })), skips: z.array(z.object({ question_id: s, at: s })) });
type PackT = z.infer<typeof Pack>;
export type Saved = { key: string; folder: string; title: string; pages: number; questions: number; concepts: number; hash: string; owner: string };

// Windows forbids some characters and names in folders.
export function safeName(t: string, max = 70) {
  const x = t.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[. ]+$/, '');
  return !x || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(x) ? `Material ${x}`.trim() : x;
}
export async function hashFile(f: string) { const h = createHash('sha256'); await pipeline(createReadStream(f), h); return h.digest('hex'); }

export class Library {
  db: Db; root: string; old: string; #dirty = new Set<string>(); #going = new Map<string, { at: number; tries: number }>(); #timer: NodeJS.Timeout | null = null;
  /** `local` is a folder of this computer only, for what does not concern other devices. */
  constructor(db: Db, root: string, oldFiles: string, local = oldFiles) { this.db = db; this.root = root; this.old = oldFiles; this.#local = local; mkdirSync(root, { recursive: true }); try { for (const [k, at] of Object.entries(JSON.parse(readFileSync(this.#list, 'utf8')))) this.#going.set(k, { at: Number(at), tries: 0 }); } catch { /* nothing was left over */ } }
  #local: string; get #list() { return path.join(this.#local, 'still-to-remove.json'); }
  /** In the web version a book's file may still be in the cloud drive; this brings it here before it is opened. */
  near: (file: string) => Promise<void> = async () => {};
  dirOf(d: Row) { return path.join(d.root ?? this.root, d.folder); }
  fileOf(d: Row) { return d.folder ? path.join(this.dirOf(d), d.file) : path.join(this.old, d.file); }
  #free(title: string, root = this.root) { const base = safeName(title); let x = base, i = 2; while (existsSync(path.join(root, x)) || this.db.one("SELECT 1 x FROM documents WHERE folder=? COLLATE NOCASE AND coalesce(root,'')=?", x, root === this.root ? '' : root)) x = `${base} (${i++})`; return x; }

  // ---- the place a learner chose for their books. Past places are remembered so older saved folders can still be found.
  #paths(profile: string): string[] { const r = this.db.one("SELECT value FROM settings WHERE profile_id=? AND key='libraryPaths'", profile); return r ? JSON.parse(r.value) : []; }
  roots(profile: string) { return [this.root, ...this.#paths(profile)]; }
  // null means the usual place
  chosen(profile: string): string | null { const r = this.db.one("SELECT value FROM settings WHERE profile_id=? AND key='libraryPath'", profile); return r ? JSON.parse(r.value) : null; }
  reachable(root: string) { return existsSync(root); }
  choose(profile: string, typed: string | null): string | null {
    const put = (k: string, v: unknown) => this.db.run('INSERT INTO settings VALUES(?,?,?) ON CONFLICT(profile_id,key) DO UPDATE SET value=excluded.value', profile, k, JSON.stringify(v));
    if (!typed) { put('libraryPath', null); return null; }
    const root = checkRoot(typed, path.dirname(this.old));
    if (root === this.root) { put('libraryPath', null); return null; }
    try { mkdirSync(root, { recursive: true }); const t = path.join(root, `.suprasuta-test-${newId()}`); writeFileSync(t, ''); rmSync(t); }
    catch { throw new Error('The app cannot write to that location. Check that the drive is connected and that you may save files there.'); }
    put('libraryPath', root); put('libraryPaths', [root, ...this.#paths(profile).filter((x) => x !== root)].slice(0, 20)); this.#cache.clear(); return root;
  }
  // Moves one book. Across drives it copies, checks every file's size, and only then removes the old copy.
  async move(d: Row, root: string | null) {
    const to = root ?? this.root, from = this.dirOf(d); if ((d.root ?? null) === root || !existsSync(from)) return false;
    this.flush(); const folder = this.#free(d.title, to), dir = path.join(to, folder);
    try { await rename(from, dir); }
    catch {
      await cp(from, dir, { recursive: true, errorOnExist: true, force: false });
      for (const f of readdirSync(from)) if (statSync(path.join(from, f)).size !== statSync(path.join(dir, f)).size) { rmSync(dir, { recursive: true, force: true }); throw new Error(`“${d.title}” could not be copied completely, so it was left where it was.`); }
      rmSync(from, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
    this.db.run('UPDATE documents SET root=?, folder=? WHERE id=?', root, folder, d.id); this.#cache.clear(); return true;
  }
  // Moves a newly added file into a folder of its own. Works across drives too.
  async adopt(from: string, title: string, fileName: string, root: string | null = null) {
    const base = root ?? this.root; if (root && !existsSync(root)) throw new Error('The place you chose for your books cannot be reached. Connect the drive, or choose another place in Settings.');
    const folder = this.#free(title, base), dir = path.join(base, folder), ext = path.extname(fileName), file = safeName(path.basename(fileName, ext)) + ext, to = path.join(dir, file);
    mkdirSync(dir);
    try { await rename(from, to); } catch { await copyFile(from, to); await rm(from, { force: true }); }
    return { folder, file, root };
  }
  // Books added before the library existed get their folder at the next start.
  async migrate() {
    for (const d of this.db.all('SELECT * FROM documents WHERE folder IS NULL')) {
      const from = path.join(this.old, d.file);
      if (!existsSync(from)) { const folder = this.#free(d.title); mkdirSync(path.join(this.root, folder)); this.db.run("UPDATE documents SET folder=?, hash='' WHERE id=?", folder, d.id); this.touch(d.id); continue; }
      const hash = await hashFile(from), title = d.title, a = await this.adopt(from, title, `${title}.${d.kind}`);
      this.db.run('UPDATE documents SET folder=?, file=?, hash=? WHERE id=?', a.folder, a.file, hash, d.id); this.touch(d.id);
    }
    for (const d of this.db.all('SELECT id, folder, root FROM documents')) this.touch(d.id); // brings every folder up to date; unchanged files are left alone
    this.flush();
  }
  touch(doc: string) { this.#dirty.add(doc); }
  start() { this.#again(); this.#timer ??= setInterval(() => this.flush(), 2000); }
  stop() { clearTimeout(this.#later!); if (this.#timer) clearInterval(this.#timer); this.#timer = null; this.flush(); }
  flush() { for (const id of [...this.#dirty]) { this.#dirty.delete(id); try { this.save(id); } catch (e) { this.#dirty.add(id); if (!['EPERM', 'EBUSY', 'ENOENT'].includes((e as any).code)) console.error('Could not update the saved folder, will try again:', (e as Error).message); } } }

  save(id: string) {
    const d = this.db.one('SELECT * FROM documents WHERE id=?', id); if (!d?.folder || d.status === 'failed') return;
    const all = (sql: string) => this.db.all(sql, id), dir = this.dirOf(d); if (d.root && !existsSync(d.root)) throw Object.assign(new Error('not connected'), { code: 'ENOENT' }); mkdirSync(dir, { recursive: true });
    const pack = { app: 'Suprasuta Questionnaire', version: 1, owner: d.profile_id, title: d.title, kind: d.kind, file: d.file, hash: d.hash ?? '', bytes: d.bytes, pages: d.pages, paged: d.paged, ai_mode: d.ai_mode, coverage_mode: d.coverage_mode, edition_choice: d.edition_choice, status: d.status, created_at: d.created_at,
      sections: all('SELECT idx, level, title, page_from, page_to FROM sections WHERE document_id=? ORDER BY idx'), units: all('SELECT id, page, idx, heading, text, state, reason FROM units WHERE document_id=? ORDER BY page, idx'), pages_done: all('SELECT page, words, note FROM pages_done WHERE document_id=? ORDER BY page'),
      concepts: all('SELECT id, idx, name, statement, kind, importance, page, origin, flag, flag_note FROM concepts WHERE document_id=? ORDER BY idx'), concept_units: all('SELECT cu.concept_id, cu.unit_id FROM concept_units cu JOIN concepts c ON c.id=cu.concept_id WHERE c.document_id=?'),
      questions: all('SELECT id, concept_id, level, prompt, reference, points, hints, options, recommended, origin, parent_id, status, edited, bookmarked, note, created_at FROM questions WHERE document_id=? ORDER BY created_at'),
      cases: all('SELECT id, style, title, role, situation, facts, by, created_at FROM cases WHERE document_id=? ORDER BY created_at').map((c) => ({ ...c, questions: this.db.all('SELECT question_id q FROM case_questions WHERE case_id=? ORDER BY idx', c.id).map((r) => r.q) })) };
    const attempts = all('SELECT a.question_id, a.concept_id, a.level, a.mode, a.answer, a.felt, a.hints, a.revealed, a.score, a.category, a.certainty, a.marker, a.result, a.disputed, a.at FROM attempts a WHERE a.document_id=? ORDER BY a.at');
    const progress = { owner: d.profile_id, attempts, schedule: all('SELECT s.concept_id, s.card, s.due FROM schedule s JOIN concepts c ON c.id=s.concept_id WHERE c.document_id=?'), misconceptions: all('SELECT m.concept_id, m.belief, m.times, m.resolved, m.last_at FROM misconceptions m JOIN concepts c ON c.id=m.concept_id WHERE c.document_id=?'), skips: all('SELECT k.question_id, k.at FROM skips k JOIN questions q ON q.id=k.question_id WHERE q.document_id=?') };
    this.#write(dir, 'qna.json', JSON.stringify(pack)); this.#write(dir, 'progress.json', JSON.stringify(progress));
    this.#write(dir, 'Questions and answers.md', readable(pack as any)); if (attempts.length) this.#write(dir, 'My answers.md', answers(d.title, attempts, pack.questions));
  }
  // Written beside the old file and then swapped in, so a power cut can never leave half a file.
  #write(dir: string, name: string, text: string) { const to = path.join(dir, name), tmp = to + '.tmp'; if (existsSync(to) && readFileSync(to, 'utf8') === text) return; writeFileSync(tmp, text); renameSync(tmp, to); }

  #read(root: string, folder: string): PackT | null {
    if (folder !== path.basename(folder) || folder.startsWith('.')) return null;
    try { const r = Pack.safeParse(JSON.parse(readFileSync(path.join(root, folder, 'qna.json'), 'utf8'))); return r.success ? r.data : null; } catch { return null; }
  }
  #cache = new Map<string, { at: number; v: Omit<Saved, 'key'> | null }>();
  // Saved folders that no profile currently has open. Another profile's own material is never listed.
  saved(profile: string): Saved[] {
    const id = (root: string, folder: string) => `${root}|${folder}`.toLowerCase(), used = new Set(this.db.all('SELECT folder, root FROM documents').map((r) => id(r.root ?? this.root, String(r.folder)))), people = new Set(this.db.all('SELECT id FROM profiles').map((r) => r.id));
    return this.roots(profile).flatMap((root, i) => { let dirs: string[] = []; try { dirs = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { /* a drive that is not connected */ }
      return dirs.filter((n) => !used.has(id(root, n)) && !this.#going.has(path.join(root, n))).flatMap((n) => { const x = this.#summary(root, n); return x && (x.owner === profile || !people.has(x.owner)) ? [{ ...x, key: `${i}/${n}` }] : []; }); });
  }
  #summary(root: string, folder: string) {
    const k = path.join(root, folder), c = this.#cache.get(k); if (c && Date.now() - c.at < 30_000) return c.v;
    const p = this.#read(root, folder), v = p && { folder, title: p.title, pages: p.pages, questions: p.questions.filter((q) => q.status === 'active' && !['tutor', 'teach', 'case'].includes(q.origin)).length, concepts: p.concepts.length, hash: p.hash, owner: p.owner };
    this.#cache.set(k, { at: Date.now(), v }); return v;
  }
  // "0/My book": which of the learner's places, then the folder. Only keys that `saved` itself lists are accepted.
  #place(profile: string, key: string) { const i = key.indexOf('/'), x = this.saved(profile).find((s) => s.key === key), root = this.roots(profile)[Number(key.slice(0, i))]; return x && root ? { root, folder: x.folder } : null; }
  // The same file added again: hand back what exists instead of paying for it twice.
  mine(profile: string, hash: string) { return this.db.one("SELECT id FROM documents WHERE profile_id=? AND hash=? AND status<>'failed'", profile, hash)?.id as string | undefined; }
  match(profile: string, hash: string) { return this.saved(profile).find((x) => x.hash === hash && x.questions > 0)?.key; }

  // Brings a saved folder back into the app. No AI is used. Progress returns only to the profile it belongs to.
  restore(profile: string, key: string): string {
    const at = this.#place(profile, key), p = at && this.#read(at.root, at.folder); if (!at || !p) throw new Error('This saved folder cannot be opened. Its qna.json file may be missing or damaged.');
    const id = newId(), ids = new Map<string, string>(), map = (x: string) => { let v = ids.get(x); if (!v) ids.set(x, (v = newId())); return v; }, concepts = new Set(p.concepts.map((c) => c.id)), units = new Set(p.units.map((u) => u.id)), db = this.db;
    let prog: z.infer<typeof Progress> | null = null;
    try { const r = Progress.safeParse(JSON.parse(readFileSync(path.join(at.root, at.folder, 'progress.json'), 'utf8'))); if (r.success && r.data.owner === profile) prog = r.data; } catch { /* no progress to bring back */ }
    db.tx(() => {
      db.insert('documents', { id, profile_id: profile, title: p.title.slice(0, 200), kind: p.kind, file: path.basename(p.file), folder: at.folder, root: at.root === this.root ? null : at.root, hash: p.hash, bytes: p.bytes, pages: p.pages, paged: p.paged, ai_mode: p.ai_mode, coverage_mode: p.coverage_mode, edition_choice: p.edition_choice, status: 'ready', created_at: now() });
      for (const x of p.sections) db.insert('sections', { ...x, id: newId(), document_id: id });
      for (const x of p.units) db.insert('units', { ...x, id: map(x.id), document_id: id });
      for (const x of p.pages_done) db.insert('pages_done', { ...x, document_id: id });
      for (const x of p.concepts) db.insert('concepts', { ...x, id: map(x.id), document_id: id });
      for (const x of p.concept_units) if (concepts.has(x.concept_id) && units.has(x.unit_id)) db.insert('concept_units', { concept_id: map(x.concept_id), unit_id: map(x.unit_id) });
      const qs = new Set<string>();
      for (const x of p.questions) if (concepts.has(x.concept_id)) { qs.add(x.id); db.insert('questions', { ...x, id: map(x.id), concept_id: map(x.concept_id), parent_id: x.parent_id ? map(x.parent_id) : null, document_id: id }); }
      for (const { questions, ...x } of p.cases) { const mine = questions.filter((q) => qs.has(q)); if (!mine.length) continue; db.insert('cases', { ...x, id: map(x.id), document_id: id }); mine.forEach((q, idx) => db.insert('case_questions', { case_id: map(x.id), question_id: map(q), idx })); }
      if (!prog) return;
      for (const x of prog.attempts) if (qs.has(x.question_id)) db.insert('attempts', { ...x, id: newId(), profile_id: profile, document_id: id, question_id: map(x.question_id), concept_id: map(x.concept_id) });
      for (const x of prog.schedule) if (concepts.has(x.concept_id)) db.insert('schedule', { ...x, concept_id: map(x.concept_id) });
      for (const x of prog.misconceptions) if (concepts.has(x.concept_id)) db.insert('misconceptions', { ...x, id: newId(), concept_id: map(x.concept_id) });
      for (const x of prog.skips) if (qs.has(x.question_id)) db.insert('skips', { question_id: map(x.question_id), profile_id: profile, at: x.at });
    });
    this.#cache.clear(); this.touch(id); return id;
  }
  forget(doc: string) { this.#dirty.delete(doc); this.#cache.clear(); }
  eraseSaved(profile: string, key: string) { const at = this.#place(profile, key); if (at) this.erase(at.folder, at.root); }
/** Deletes a book's folder. OneDrive or another program may hold it for a moment. The book is gone from the app either way, so that is no error: false means the rest of the folder goes a little later. */
  erase(folder: string, root: string | null = null): boolean {
    this.#cache.clear(); if (!folder || folder !== path.basename(folder) || folder === '..' || folder === '.') return true;
    return this.remove(path.join(root ?? this.root, folder));
  }
  /** Removes one folder now, or as soon as other programs let go of it. */
  remove(dir: string): boolean {
    if (this.#gone(dir)) return true; this.#going.set(dir, { at: Date.now(), tries: 0 }); this.#noteGoing(); this.#again(); return false;
  }
  /** Replaced in tests, to play a program that holds a folder. */
  wipe = (dir: string) => rmSync(dir, { recursive: true, force: true, maxRetries: 2, retryDelay: 60 });
  #gone(dir: string) {
    const go = () => { try { this.wipe(dir); return !existsSync(dir); } catch { return false; } }, free = (d: string) => { try { chmodSync(d, 0o777); for (const e of readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) free(path.join(d, e.name)); else if (e.isFile()) chmodSync(path.join(d, e.name), 0o666); } catch { /* the next try decides */ } };
    try { rmSync(path.join(dir, 'qna.json'), { force: true }); } catch { /* then the folder is still held */ } if (go()) return true; free(dir); return go(); // files marked "read-only" are freed first
  }
  #noteGoing() { try { if (this.#going.size) { mkdirSync(this.#local, { recursive: true }); writeFileSync(this.#list, JSON.stringify(Object.fromEntries([...this.#going].map(([k, x]) => [k, x.at])))); } else rmSync(this.#list, { force: true }); } catch { /* it is tried again anyway while the app runs */ } }
  /** Tries again after 1, 2, 4 … seconds, at most every ten minutes, and after the next start. A folder that is in use again, or that got new files since, is left alone. */
  #again() {
    const least = Math.min(...[...this.#going.values()].map((x) => x.tries)); if (!Number.isFinite(least)) return; clearTimeout(this.#later!);
    this.#later = setTimeout(() => { for (const [dir, x] of [...this.#going]) { const used = this.db.all('SELECT folder, root FROM documents').some((d) => path.join(d.root ?? this.root, String(d.folder)).toLowerCase() === dir.toLowerCase()); if (used || this.#newer(dir, x.at) || this.#gone(dir)) this.#going.delete(dir); else x.tries++; } this.#noteGoing(); this.#cache.clear(); this.#again(); }, Math.min(600_000, 1000 * 2 ** least)); this.#later.unref?.();
  }
  #later: NodeJS.Timeout | null = null;
  #newer(dir: string, at: number): boolean { try { return readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() ? this.#newer(path.join(dir, e.name), at) : statSync(path.join(dir, e.name)).mtimeMs > at + 2000)); } catch { return false; } }
  /** How many folders are still held by another program. */
  get waiting() { return this.#going.size; }
}

// The learner may choose any ordinary folder of their own, but not Windows itself, program folders, a whole drive's root clutter, or network addresses.
export function checkRoot(typed: string, dataDir: string): string {
  const t = typed.trim().replace(/^"|"$/g, '');
  if (!t || t.includes('\0') || !path.isAbsolute(t) || (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(t))) throw new Error('Give the full path of a folder on this computer, such as D:\\My Books.');
  const full = path.resolve(t), low = full.toLowerCase() + path.sep, bad = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, process.env.APPDATA, dataDir, ...(process.platform === 'win32' ? [] : ['/etc', '/usr', '/bin', '/proc', '/sys', '/dev'])].filter(Boolean) as string[];
  if (bad.some((b) => low.startsWith(path.resolve(b).toLowerCase() + path.sep))) throw new Error('That folder belongs to Windows or to a program. Please choose one of your own folders.');
  return path.basename(full).toLowerCase() === FOLDER.toLowerCase() ? full : path.join(full, FOLDER);
}
export const FOLDER = 'QnA-Built-by-apps';
const line = (t: string) => t.replace(/\s+/g, ' ').trim();
function readable(p: PackT) {
  const out = [`# ${line(p.title)}`, '', `Questions and answers written by Suprasuta Questionnaire. ${p.concepts.length} concepts, ${p.questions.filter((q) => q.status === 'active').length} questions, ${p.pages_done.length} of ${p.pages} pages processed.`, '', 'This file is rewritten by the app. To change a question, edit it in the app.', ''];
  const by = new Map<string, PackT['questions']>(); for (const q of p.questions) if (q.status === 'active' && q.origin !== 'case') by.set(q.concept_id, [...(by.get(q.concept_id) ?? []), q]);
  for (const c of p.concepts) {
    out.push(`## ${line(c.name)}`, '', `Page ${c.page ?? '?'}. ${line(c.statement)}`, '');
    for (const q of (by.get(c.id) ?? []).sort((a, b) => a.level - b.level)) {
      out.push(`**${LEVELS[q.level].name}: ${line(q.prompt)}**`, '');
      if (q.options) { for (const o of JSON.parse(q.options)) out.push(`- ${line(String(o.text))}${o.correct ? ' (correct)' : ''}`); out.push(''); }
      out.push(`Answer: ${line(q.reference)}`, '');
    }
    if (!by.has(c.id)) out.push('No questions written yet.', '');
  }
  const all = new Map(p.questions.map((q) => [q.id, q])), scenes = p.cases.map((c) => ({ c, qs: c.questions.map((i) => all.get(i)).filter((q) => q?.status === 'active') })).filter((x) => x.qs.length); if (scenes.length) out.push('# Scenarios', '');
  for (const { c, qs } of scenes) {
    out.push(`## ${line(c.title)}`, '', ...(c.role ? [`You are: ${line(c.role)}`, ''] : []), c.situation.trim(), '', ...(JSON.parse(c.facts) as string[]).map((f) => `- ${line(f)}`), '');
    qs.forEach((q, i) => { out.push(`**${i + 1}. ${line(q!.prompt)}**`, ''); if (q!.options) { for (const o of JSON.parse(q!.options)) out.push(`- ${line(String(o.text))}${o.correct ? ' (correct)' : ''}: ${line(String(o.why))}`); out.push(''); } out.push(`Answer: ${line(q!.reference)}`, ''); });
  }
  return out.join('\n');
}
function answers(title: string, list: Row[], qs: Row[]) {
  const q = new Map(qs.map((x) => [x.id, x.prompt])), out = [`# My answers: ${line(title)}`, ''];
  for (const a of [...list].reverse()) out.push(`## ${line(q.get(a.question_id) ?? 'Question')}`, '', `${new Date(a.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. ${a.revealed ? 'Looked at the answer.' : a.score === null ? 'Not scored.' : `${a.score}%.`}`, '', ...(a.answer ? [a.answer.split('\n').map((x: string) => `> ${x}`).join('\n'), ''] : []));
  return out.join('\n');
}
