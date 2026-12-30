// The learner's own folder: Profiles\<name>\ with a summary, one table per area, saved reports, and a place for their own files. Also the record browser and restoring from an export.
import type { FastifyInstance, FastifyReply } from 'fastify';
import { copyFileSync, createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { standing } from '../shared/habits.ts';
import { AREAS, KEYS, show, total } from '../shared/measure.ts';
import { newId, type Db, type Row } from './db.ts';
import { BrainIn, DRILL_KINDS } from './learn/brain.ts';
import { safeName, type Library } from './library.ts';
import { books, changesOf, days, dayShape, drillArea, drillName, habitsOf, masteryAt } from './progress.ts';
import { nice, page, report } from './report.ts';
import { NotFound } from './study.ts';
import { TalkShape } from './teach.ts';
import { dayOf, REPEATS, EVENTS } from './tasks.ts';

class Refused extends Error { statusCode = 400; }
const one = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
/** One cell. Text that a spreadsheet would run as a formula is made plain. */
export const cell = (v: unknown) => { let s = one(v); if (typeof v !== 'number' && /^[=+\-@]/.test(s)) s = "'" + s; return /[",]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
const csv = (head: string[], rows: unknown[][]) => '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
const when = (iso: string) => `${dayOf(Date.parse(iso))} ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
/** Which file belongs to which task. The file itself is in My files, where the learner can see it. */
const AttachShape = z.object({ task: z.string().max(60), path: z.string().max(1000), name: z.string().max(200) });
export const MINE = 'My files', TASKS = 'To do', REPORTS = 'Reports', RECORDS = 'Records', BIN = 'Removed';
type Column = { name: string; of: (r: Row) => unknown };
/** The tables behind both the record browser and the files in Records. */
const TABLES: Record<string, { name: string; file: string; sql: string; at: (r: Row) => string; cols: Column[]; drop?: string; note?: string }> = {
  answers: { name: 'Answers', file: 'Learning and revision.csv', sql: 'SELECT a.*, q.prompt, c.name concept, d.title book FROM attempts a JOIN questions q ON q.id=a.question_id JOIN concepts c ON c.id=a.concept_id JOIN documents d ON d.id=a.document_id WHERE a.profile_id=? ORDER BY a.at DESC', at: (r) => r.at, drop: 'attempts', cols: [{ name: 'Book', of: (r) => r.book }, { name: 'Concept', of: (r) => r.concept }, { name: 'Question', of: (r) => r.prompt }, { name: 'Your answer', of: (r) => (r.revealed ? 'Looked at the answer' : r.answer) }, { name: 'Mark', of: (r) => r.score }] },
  exercises: { name: 'Puzzles and exercises', file: 'Puzzles and exercises.csv', sql: "SELECT id, kind, score, at, json_extract(detail,'$.level') level, json_extract(detail,'$.method') method, json_extract(detail,'$.seconds') seconds FROM drills WHERE profile_id=? ORDER BY at DESC", at: (r) => r.at, drop: 'drills', cols: [{ name: 'Area', of: (r) => drillArea(r.kind) }, { name: 'Exercise', of: (r) => drillName(r.kind) }, { name: 'Level', of: (r) => r.level }, { name: 'Score', of: (r) => r.score }, { name: 'Seconds', of: (r) => r.seconds }] },
  focus: { name: 'Focus sessions', file: 'Focus.csv', sql: 'SELECT f.*, d.title book FROM focus f LEFT JOIN documents d ON d.id=f.document_id WHERE f.profile_id=? AND (f.answered>0 OR f.active>=60) ORDER BY f.started_at DESC', at: (r) => r.started_at, drop: 'focus', cols: [{ name: 'Book', of: (r) => r.book }, { name: 'Planned minutes', of: (r) => r.planned }, { name: 'Minutes', of: (r) => Math.round(r.active / 60) }, { name: 'Questions', of: (r) => r.answered }, { name: 'Concentration of 5', of: (r) => r.concentration }, { name: 'Wanted to explain', of: (r) => r.goal }] },
  tasks: { name: 'To do', file: 'To do.csv', sql: "SELECT t.*, p.title parent FROM tasks t LEFT JOIN tasks p ON p.id=t.parent_id WHERE t.profile_id=? ORDER BY coalesce(t.done_at,t.at) DESC", at: (r) => r.done_at ?? r.at, drop: 'tasks', cols: [{ name: 'Kind', of: (r) => r.kind }, { name: 'Title', of: (r) => r.title }, { name: 'Part of', of: (r) => r.parent }, { name: 'State', of: (r) => (r.done_at ? 'Done' : r.state === 'doing' ? 'Doing' : 'To do') }, { name: 'Due', of: (r) => r.due }, { name: 'Added', of: (r) => dayOf(Date.parse(r.at)) }] },
  habits: { name: 'Habit days', file: 'Habits.csv', sql: "SELECT l.habit_id || '|' || l.day id, l.day, h.name, h.who FROM habit_log l JOIN habits h ON h.id=l.habit_id WHERE h.profile_id=? ORDER BY l.day DESC", at: (r) => r.day + 'T12:00:00', cols: [{ name: 'Habit', of: (r) => r.name }, { name: 'Becoming', of: (r) => r.who }] },
  changes: { name: 'Life changes', file: 'Life changes.csv', sql: 'SELECT * FROM changes WHERE profile_id=? ORDER BY day DESC', at: (r) => r.day + 'T12:00:00', drop: 'changes', cols: [{ name: 'Area', of: (r) => r.area }, { name: 'What changed', of: (r) => r.title }, { name: 'Before', of: (r) => r.before }, { name: 'Now', of: (r) => r.after }] },
  notes: { name: 'Daily notes', file: 'Daily notes.csv', sql: "SELECT * FROM brain WHERE profile_id=? AND kind='note' ORDER BY at DESC", at: (r) => r.at, drop: 'brain', cols: [{ name: 'Prompt', of: (r) => JSON.parse(r.data).prompt }, { name: 'Note', of: (r) => JSON.parse(r.data).text }] },
};
const rowsOf = (db: Db, p: string, k: string) => db.all(TABLES[k].sql, p).map((r) => ({ id: r.id as string, day: dayOf(Date.parse(TABLES[k].at(r))), at: TABLES[k].at(r).length > 19 ? when(TABLES[k].at(r)) : dayOf(Date.parse(TABLES[k].at(r))), cells: TABLES[k].cols.map((c) => c.of(r) ?? '') }));

export class ProfileFolder {
  db: Db; lib: Library; clock: () => number; #dirty = new Set<string>(); #t: NodeJS.Timeout | null = null;
  constructor(db: Db, lib: Library, clock: () => number) { this.db = db; this.lib = lib; this.clock = clock; }
  start(ms = 20_000) { for (const p of this.db.all('SELECT id FROM profiles')) this.touch(p.id); this.#t = setInterval(() => this.flush(), ms); this.#t.unref(); setTimeout(() => this.flush(), 1500).unref(); }
  stop() { if (this.#t) clearInterval(this.#t); this.flush(); }
  touch(p: string) { this.#dirty.add(p); }
  flush() { for (const p of [...this.#dirty]) { this.#dirty.delete(p); try { this.write(p); } catch (e) { this.#dirty.add(p); if (!['EPERM', 'EBUSY', 'ENOENT'].includes((e as any).code)) console.error('Could not update the profile folder:', (e as Error).message); } } }
  /** Beside the folder of books: in the usual place, or in the one the learner chose. */
  dir(p: string) {
    const chosen = this.lib.chosen(p); if (chosen && !this.lib.reachable(chosen)) throw Object.assign(new Refused('The place you chose for your files cannot be reached. Connect the drive, or choose another place in Settings.'), { code: 'ENOENT' }); const base = path.join(path.dirname(chosen ?? this.lib.root), 'Profiles'), name = safeName(String(this.db.one('SELECT name FROM profiles WHERE id=?', p)!.name), 40);
    for (let i = 1; ; i++) { const d = path.join(base, i > 1 ? `${name} (${i})` : name), who = path.join(d, '.owner'); if (!existsSync(d)) { mkdirSync(path.join(d, MINE), { recursive: true }); mkdirSync(path.join(d, REPORTS)); mkdirSync(path.join(d, RECORDS)); writeFileSync(who, p); return d; } if (existsSync(who) && readFileSync(who, 'utf8').trim() === p) return d; }
  }
  /** After another place was chosen, the folder moves there. Across drives it is copied and checked before the old one goes. */
  async follow(p: string, was: string) {
    const to = this.dir(p); if (to === was || !existsSync(was)) return; const files = (d: string, r = ''): string[] => readdirSync(path.join(d, r), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (mkdirSync(path.join(to, r, f.name), { recursive: true }), files(d, path.join(r, f.name))) : f.isFile() ? [path.join(r, f.name)] : []));
    const list = files(was).filter((f) => f !== '.owner' && !f.endsWith('.tmp')), clash = list.filter((f) => existsSync(path.join(to, f)) && !f.startsWith(RECORDS) && f !== 'Summary.md'); if (clash.length) throw new Refused(`${clash.length} file${clash.length > 1 ? 's are' : ' is'} already in the new place, so nothing was moved. Your files are still in ${was}.`);
    for (const f of list) { mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); copyFileSync(path.join(was, f), path.join(to, f)); if (statSync(path.join(was, f)).size !== statSync(path.join(to, f)).size) throw new Refused(`“${f}” could not be copied completely. Your files are still in ${was}.`); }
    rmSync(was, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  #put(file: string, text: string) { if (existsSync(file) && readFileSync(file, 'utf8') === text) return; mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file + '.tmp', text); renameSync(file + '.tmp', file); }
  write(p: string) {
    const d = this.dir(p), today = dayOf(this.clock()), all = days(this.db, p, today), rec = (f: string) => path.join(d, RECORDS, f);
    for (const [k, t] of Object.entries(TABLES)) {
      const head = ['Record', 'When', ...t.cols.map((c) => c.name)], rows = rowsOf(this.db, p, k).map((r) => [r.id, r.at, ...r.cells]); let text = csv(head, rows);
      // Answers from a book that was taken out stay in this file, although the app itself no longer holds them.
      if (k === 'answers' && existsSync(rec(t.file))) { const have = new Set(rows.map((r) => String(r[0]))), kept = readFileSync(rec(t.file), 'utf8').split('\r\n').slice(1).filter((l) => l && !have.has(l.slice(0, l.indexOf(',')))); if (kept.length) text += kept.join('\r\n') + '\r\n'; }
      this.#put(rec(t.file), text);
    }
    this.#put(rec('Daily totals.csv'), csv(['Day', ...KEYS], all.map((r) => [r.day, ...KEYS.map((k) => Math.round(r[k] * 10) / 10)])));
    this.#put(rec('Books.csv'), csv(['Book', 'Added', 'Concepts', 'Tried', 'Answers', 'Average mark'], books(this.db, p).map((b) => [b.title, b.added, b.concepts, b.tried, b.answers, b.average])));
    const t = total(all), m = masteryAt(this.db, p, today), H = habitsOf(this.db, p), out = [`# ${one(this.db.one('SELECT name FROM profiles WHERE id=?', p)!.name)}`, '', `Brought up to date on ${nice(today)}. The app rewrites this file; your own notes belong in “${MINE}”.`, '', all[0] ? `Records began on ${nice(all[0].day)}.` : 'Nothing has been recorded yet.', ''];
    for (const a of AREAS) out.push(`## ${a.name}`, '', ...[a.main, ...a.more].map((x) => `- ${x.name[0].toUpperCase() + x.name.slice(1)}: ${show(x, x.of(t))}`), ...(a.id === 'learn' ? [`- Concepts understood now: ${m.understood}`, `- Retained for a week or more: ${m.retained}`] : []), ...(a.id === 'habit' ? H.map((h) => `- ${one(h.name)}: ${standing(h, today).total} times${h.ended ? ', finished' : ''}`) : []), '');
    const c = changesOf(this.db, p).slice(0, 30); if (c.length) out.push('## Latest changes', '', ...c.map((x) => `- ${x.day}: ${one(x.title)}${x.after ? `. Now: ${one(x.after)}` : ''}`), '');
    this.#put(path.join(d, 'Summary.md'), out.join('\n'));
  }
  /** Takes one answer out of the kept file too, when the learner deletes it. */
  purge(p: string, id: string) { const f = path.join(this.dir(p), RECORDS, TABLES.answers.file); if (existsSync(f)) this.#put(f, readFileSync(f, 'utf8').split('\r\n').filter((l) => !l.startsWith(id + ',')).join('\r\n')); }
  /** When a profile is deleted, everything the app wrote goes. The learner's own files stay. */
  erase(p: string) { const d = this.dir(p); this.#dirty.delete(p); for (const x of [RECORDS, 'Summary.md', REPORTS]) rmSync(path.join(d, x), { recursive: true, force: true }); if (existsSync(path.join(d, MINE)) && !readdirSync(path.join(d, MINE)).length) rmSync(d, { recursive: true, force: true }); }
}

const TEXT = new Set(['.md', '.txt', '.csv']), IMAGE: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
export function fileRoutes(app: FastifyInstance, db: Db, clock: () => number, folder: ProfileFolder) {
  const today = () => dayOf(clock());
  // Every path is checked twice: as written, and after following any link on the disk.
  const at = (p: string, rel: string, need = true) => { const base = realpathSync(folder.dir(p)), r = String(rel ?? '').replaceAll('\\', '/'); if (r.includes('\0') || r.includes(':') || path.isAbsolute(r) || r.split('/').some((x) => x === '..' || x.startsWith('.'))) throw new Refused('That path is not allowed.'); const full = path.resolve(base, r); if (full !== base && !full.startsWith(base + path.sep)) throw new Refused('That path is not allowed.'); let up = full; while (!existsSync(up)) up = path.dirname(up); const real = realpathSync(up); if (real !== base && !real.startsWith(base + path.sep)) throw new Refused('That path is not allowed.'); if (need && !existsSync(full)) throw new NotFound('That file is not here any more.'); return { base, full, rel: path.relative(base, full).replaceAll('\\', '/') }; };
  const mine = (rel: string) => rel === MINE || rel.startsWith(MINE + '/'), change = (rel: string) => { if (!(mine(rel) && rel !== MINE) && !rel.startsWith(REPORTS + '/')) throw new Refused(`The app looks after that file. You can change what is in “${MINE}” and “${REPORTS}”.`); };
  const free = (dir: string, name: string) => { const e = path.extname(name), b = path.basename(name, e); let x = name, i = 2; while (existsSync(path.join(dir, x))) x = `${b} (${i++})${e}`; return x; }, clean = (n: string) => { const e = path.extname(n).slice(0, 12).replace(/[^.\w]/g, ''); return safeName(path.basename(n, path.extname(n)), 100) + e; };
  app.get('/api/files', async (req) => { folder.flush(); folder.write(req.profile); const x = at(req.profile, (req.query as any).path ?? ''); if (!statSync(x.full).isDirectory()) throw new Refused('That is a file, not a folder.'); return { root: x.base, path: x.rel, mine: mine(x.rel), items: readdirSync(x.full).filter((n) => !n.startsWith('.') && !n.endsWith('.tmp')).map((n) => ({ n, s: lstatSync(path.join(x.full, n)) })).filter((i) => !i.s.isSymbolicLink()).map(({ n, s }) => ({ name: n, path: x.rel ? `${x.rel}/${n}` : n, dir: s.isDirectory(), size: s.size, at: s.mtime.toISOString(), canChange: (mine(x.rel) && !(x.rel === MINE && n === BIN)) || x.rel === REPORTS, text: TEXT.has(path.extname(n).toLowerCase()), image: !!IMAGE[path.extname(n).toLowerCase()] })).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)) }; });
  app.get('/api/files/get', async (req, reply: FastifyReply) => { const q = req.query as any, x = at(req.profile, q.path), s = statSync(x.full); if (!s.isFile()) throw new Refused('Choose a file, not a folder.'); const e = path.extname(x.full).toLowerCase(), look = q.look === '1' && IMAGE[e]; reply.header('content-type', look ? IMAGE[e] : 'application/octet-stream').header('content-length', s.size); if (!look) reply.header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(x.full))}`); return reply.send(createReadStream(x.full)); });
  app.get('/api/files/text', async (req) => { const x = at(req.profile, (req.query as any).path), s = statSync(x.full); if (!TEXT.has(path.extname(x.full).toLowerCase())) throw new Refused('Only text files can be opened here. Download this one instead.'); if (s.size > 2_000_000) throw new Refused('This file is too long to open here. Download it instead.'); return { text: readFileSync(x.full, 'utf8').replace(/^\uFEFF/, ''), canChange: mine(x.rel) }; });
  app.put('/api/files/text', { bodyLimit: 4_000_000 }, async (req) => { const b = z.object({ path: z.string().max(1000), text: z.string().max(2_000_000), make: z.boolean().default(false) }).parse(req.body), x = at(req.profile, b.path, !b.make); if (!mine(x.rel) || !TEXT.has(path.extname(x.full).toLowerCase())) throw new Refused(`Only .md, .txt and .csv files in “${MINE}” can be edited here.`); if (b.make) { const dir = path.dirname(x.full), n = free(dir, clean(path.basename(x.full))); mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, n), b.text, { flag: 'wx' }); return { name: n }; } writeFileSync(x.full + '.tmp', b.text); renameSync(x.full + '.tmp', x.full); return { ok: true }; });
  app.post('/api/files/upload', async (req) => { const x = at(req.profile, (req.query as any).path ?? MINE); if (!mine(x.rel) || !statSync(x.full).isDirectory()) throw new Refused(`Upload into “${MINE}”.`); const f = await req.file({ limits: { fileSize: 500_000_000 } }); if (!f) throw new Refused('Choose a file first.'); const n = free(x.full, clean(f.filename)), to = path.join(x.full, n); await pipeline(f.file, createWriteStream(to + '.tmp', { flags: 'wx' })); if (f.file.truncated) { rmSync(to + '.tmp', { force: true }); throw new Refused('That file is larger than 500 MB.'); } renameSync(to + '.tmp', to); return { name: n }; });
  app.post('/api/files/folder', async (req) => { const b = z.object({ path: z.string().max(1000), name: z.string().trim().min(1).max(100) }).parse(req.body), x = at(req.profile, b.path); if (!mine(x.rel)) throw new Refused(`Make folders inside “${MINE}”.`); const n = free(x.full, safeName(b.name, 80)); mkdirSync(path.join(x.full, n)); return { name: n }; });
  app.post('/api/files/rename', async (req) => { const b = z.object({ path: z.string().max(1000), name: z.string().trim().min(1).max(150) }).parse(req.body), x = at(req.profile, b.path); change(x.rel); if (x.rel === `${MINE}/${BIN}`) throw new Refused('That folder is needed by the app.'); const dir = path.dirname(x.full), isDir = statSync(x.full).isDirectory(), old = path.extname(x.full), n = isDir ? safeName(b.name, 80) : clean(b.name.toLowerCase().endsWith(old.toLowerCase()) ? b.name : b.name + old), to = free(dir, n); renameSync(x.full, path.join(dir, to)); const now = path.dirname(x.rel) + '/' + to; for (const r of attached(req.profile)) if (r.path === x.rel || r.path.startsWith(x.rel + '/')) db.run('UPDATE brain SET data=? WHERE id=?', JSON.stringify({ task: r.task, name: r.name, path: now + r.path.slice(x.rel.length) }), r.id); return { name: to }; });
  // ---------- files that belong to a task
  const attached = (p: string, task?: string) => db.all("SELECT id, data FROM brain WHERE profile_id=? AND kind='attach' ORDER BY at", p).map((r) => ({ id: r.id as string, ...AttachShape.parse(JSON.parse(r.data)) })).filter((r) => !task || r.task === task);
  const taskOf = (req: any) => { const id = (req.params as any).id; if (!db.one("SELECT 1 x FROM tasks WHERE id=? AND profile_id=? AND kind='task'", id, req.profile)) throw new NotFound('That task is not here any more.'); return id as string; };
  app.get('/api/tasks/:id/files', async (req) => attached(req.profile, taskOf(req)).map((r) => { const f = path.join(folder.dir(req.profile), r.path), here = existsSync(f); return { id: r.id, name: r.name, path: r.path, here, size: here ? statSync(f).size : 0, image: !!IMAGE[path.extname(r.path).toLowerCase()] }; }));
  app.post('/api/tasks/:id/files', async (req) => { const task = taskOf(req), f = await req.file({ limits: { fileSize: 500_000_000 } }); if (!f) throw new Refused('Choose a file first.'); if (attached(req.profile, task).length >= 20) throw new Refused('A task can hold 20 files.'); const dir = path.join(folder.dir(req.profile), MINE, TASKS); mkdirSync(dir, { recursive: true }); const n = free(dir, clean(f.filename)), to = path.join(dir, n); await pipeline(f.file, createWriteStream(to + '.tmp', { flags: 'wx' })); if (f.file.truncated) { rmSync(to + '.tmp', { force: true }); throw new Refused('That file is larger than 500 MB.'); } renameSync(to + '.tmp', to); db.insert('brain', { id: newId(), profile_id: req.profile, kind: 'attach', data: JSON.stringify({ task, path: `${MINE}/${TASKS}/${n}`, name: n }), at: new Date(clock()).toISOString() }); return { name: n }; });
  // Taken off the last task that has it, the file moves to “Removed”, so nothing is lost by a slip.
  app.delete('/api/tasks/:id/files/:file', async (req) => { const r = attached(req.profile, taskOf(req)).find((x) => x.id === (req.params as any).file); if (!r) throw new NotFound('That file is not here any more.'); db.run('DELETE FROM brain WHERE id=?', r.id); const base = folder.dir(req.profile), f = path.join(base, r.path); if (r.path.startsWith(`${MINE}/${TASKS}/`) && existsSync(f) && !attached(req.profile).some((x) => x.path === r.path)) { const bin = path.join(base, MINE, BIN); mkdirSync(bin, { recursive: true }); renameSync(f, path.join(bin, free(bin, path.basename(f)))); } return { ok: true }; });
  // Deleting moves things to “Removed”. Deleting them there is for good.
  app.post('/api/files/delete', async (req) => { const b = z.object({ path: z.string().max(1000) }).parse(req.body), x = at(req.profile, b.path); change(x.rel); const bin = path.join(x.base, MINE, BIN); if (x.full === bin) throw new Refused('That folder is needed by the app.'); if (x.full.startsWith(bin + path.sep)) { rmSync(x.full, { recursive: true, force: true }); return { gone: true }; } mkdirSync(bin, { recursive: true }); const n = free(bin, path.basename(x.full)); renameSync(x.full, path.join(bin, n)); return { gone: false }; });
  app.post('/api/files/open', async (req) => { const { execFile } = await import('node:child_process'); const d = folder.dir(req.profile); if (process.platform === 'win32' && !process.env.SQ_NO_OPEN) execFile('explorer.exe', [d], () => {}); return { path: d }; });

  const Ask = z.object({ from: dayShape, to: dayShape, from2: dayShape.optional(), to2: dayShape.optional(), areas: z.array(z.string().max(20)).max(10).optional() }).refine((q) => q.from <= q.to && (!q.from2 || !q.to2 || q.from2 <= q.to2), 'The first day must come before the last.');
  const make = (p: string, q: z.infer<typeof Ask>) => report(db, p, db.one('SELECT name FROM profiles WHERE id=?', p)!.name, today(), q);
  app.post('/api/report', async (req) => ({ html: make(req.profile, Ask.parse(req.body)) }));
  app.post('/api/report/page', async (req) => { const q = Ask.parse(req.body), name = `Progress ${q.from} to ${q.to}`; return { name, page: page(make(req.profile, q), name) }; });
  app.post('/api/report/save', async (req) => { const q = Ask.parse(req.body), d = path.join(folder.dir(req.profile), REPORTS), t = `Progress ${q.from} to ${q.to}`; mkdirSync(d, { recursive: true }); const n = free(d, t + '.html'); writeFileSync(path.join(d, n), page(make(req.profile, q), t)); return { name: n, path: `${REPORTS}/${n}` }; });

  // ---------- the record browser
  const table = (k: string) => { if (!Object.hasOwn(TABLES, k)) throw new NotFound('There is no such table.'); return TABLES[k]; };
  app.get('/api/records', async (req) => Object.entries(TABLES).map(([id, t]) => ({ id, name: t.name, n: rowsOf(db, req.profile, id).length })));
  app.get('/api/records/:area', async (req) => { const k = (req.params as any).area, t = table(k), q = z.object({ from: dayShape.optional(), to: dayShape.optional(), q: z.string().max(200).default(''), page: z.coerce.number().int().min(0).max(100000).default(0) }).parse(req.query), all = rowsOf(db, req.profile, k).filter((r) => (!q.from || r.day >= q.from) && (!q.to || r.day <= q.to) && (!q.q || r.cells.join(' ').toLowerCase().includes(q.q.toLowerCase()))); return { columns: ['When', ...t.cols.map((c) => c.name)], total: all.length, rows: all.slice(q.page * 50, q.page * 50 + 50) }; });
  app.get('/api/records/:area/csv', async (req, reply) => { const k = (req.params as any).area, t = table(k); reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${t.file}"`); return csv(['Record', 'When', ...t.cols.map((c) => c.name)], rowsOf(db, req.profile, k).map((r) => [r.id, r.at, ...r.cells])); });
  app.delete('/api/records/:area/:id', async (req) => { const { area, id } = req.params as any, t = table(area), p = req.profile, row = rowsOf(db, p, area).find((r) => r.id === id); if (!row) throw new NotFound('That record is not here any more.'); if (area === 'habits') { const [h, d] = id.split('|'); db.run('DELETE FROM habit_log WHERE habit_id=? AND day=?', h, d); } else db.run(`DELETE FROM ${t.drop} WHERE id=? AND profile_id=?`, id, p); if (area === 'answers') { days(db, p, today(), [row.day]); folder.purge(p, id); } return { ok: true }; });

  // ---------- bringing personal records back from an export. Nothing that is already here is changed.
  const s = (n: number) => z.string().max(n), iso = z.iso.datetime(), num = z.number().finite(), flag = z.union([z.literal(0), z.literal(1)]), day = dayShape, id = s(60).min(1);
  const SHAPES: [string, string, z.ZodObject<any>][] = [
    ['drills', 'drills', z.object({ id, kind: z.enum([...DRILL_KINDS, 'recall'] as [string, ...string[]]), score: num.int().min(0).max(100), detail: s(2000), at: iso })],
    ['focus', 'focus', z.object({ id, planned: num.int(), started_at: iso, ended_at: iso.nullable(), active: num.int(), paused: num.int(), pauses: num.int(), answered: num.int(), skipped: num.int(), concentration: num.int().min(1).max(5).nullable(), reflection: s(10_000), distractions: s(100_000), goal: s(300).nullable(), goal_met: num.int().nullable(), urges: num.int() })],
    ['brain', 'brain', z.object({ id, kind: s(20), data: s(60_000), card: s(3000).nullable(), due: iso.nullable(), at: iso })],
    ['taskLists', 'task_lists', z.object({ id, name: s(60).min(1), at: iso })],
    ['tasks', 'tasks', z.object({ id, title: s(300).min(1), note: s(5000), important: flag, my_day: day.nullable(), due: day.nullable(), anchor: num.int().nullable(), remind_at: iso.nullable(), remind_on: z.enum(EVENTS).nullable(), ringing: num.int(), told: num.int(), repeat: z.enum(REPEATS).nullable(), steps: s(30_000), done_at: iso.nullable(), at: iso, kind: z.enum(['epic', 'story', 'task']), state: z.enum(['todo', 'doing']), rank: num })],
    ['habits', 'habits', z.object({ id, kind: z.enum(['build', 'break']), name: s(200).min(1), who: s(200), cue: s(250), place: s(120), tiny: s(200), pair: s(300), ease: s(300), reward: s(300), days: z.string().regex(/^[01]{7}$/), remind: s(5).nullable(), start: day, ended: day.nullable(), at: iso })],
    ['changes', 'changes', z.object({ id, day, area: s(60), title: s(300).min(1), before: s(1000), after: s(1000), at: iso })],
    ['days', 'days', z.object({ day, data: s(3000) })],
  ];
  app.post('/api/me/import', { bodyLimit: 60_000_000 }, async (req) => {
    const file = z.record(z.string(), z.unknown()).parse(req.body), p = req.profile, added: Record<string, number> = {}; let bad = 0; if (!('exported' in file)) throw new Refused('This is not an export made by this app.');
    const list = (k: string) => (Array.isArray(file[k]) ? (file[k] as any[]).slice(0, 200_000) : []), json = (t: string) => { try { return JSON.parse(t); } catch { return undefined; } }, has = (t: string, i: string) => !!db.one(`SELECT 1 x FROM ${t} WHERE id=?`, i);
    db.tx(() => {
      for (const [key, t, shape] of SHAPES) for (const raw of list(key)) {
        const r = shape.safeParse(raw); if (!r.success) { bad++; continue; } const v = r.data as Row;
        if (t === 'days') { const o = json(v.data); if (!o || typeof o !== 'object' || !Object.values(o).every((x) => typeof x === 'number')) { bad++; continue; } db.run('INSERT OR IGNORE INTO days VALUES(?,?,?)', p, v.day, v.data); continue; }
        if (has(t, v.id)) continue; if (['detail', 'reflection', 'distractions', 'steps', 'data'].some((k) => k in v && json(v[k]) === undefined) || (v.card && !json(v.card)?.due)) { bad++; continue; } if (t === 'brain' && !(v.kind === 'teach' ? TalkShape.safeParse(json(v.data)) : v.kind === 'attach' ? AttachShape.safeParse(json(v.data)) : BrainIn.safeParse({ kind: v.kind, data: json(v.data) })).success) { bad++; continue; } if (t === 'tasks' && !Array.isArray(json(v.steps))) { bad++; continue; }
        db.insert(t, { ...v, profile_id: p } as any); added[key] = (added[key] ?? 0) + 1;
      }
      // Links between things are restored only where both ends are here and belong to this person.
      const kind = (i: unknown) => db.one('SELECT kind FROM tasks WHERE id=? AND profile_id=?', String(i ?? ''), p)?.kind;
      for (const x of list('tasks')) { const k = kind(x?.id), up = kind(x?.parent_id); if ((k === 'task' && (up === 'story' || up === 'epic')) || (k === 'story' && up === 'epic')) db.run('UPDATE tasks SET parent_id=? WHERE id=? AND parent_id IS NULL', x.parent_id, x.id); if (k && db.one('SELECT 1 x FROM task_lists WHERE id=? AND profile_id=?', String(x?.list_id ?? ''), p)) db.run('UPDATE tasks SET list_id=? WHERE id=? AND list_id IS NULL', x.list_id, x.id); }
      const h = new Set(db.all('SELECT id FROM habits WHERE profile_id=?', p).map((x) => x.id)); for (const l of list('habitLog')) if (h.has(l?.habit_id) && day.safeParse(l.day).success) added.habitDays = (added.habitDays ?? 0) + Number(db.run('INSERT OR IGNORE INTO habit_log VALUES(?,?)', l.habit_id, l.day).changes); else bad++;
    }); folder.touch(p); return { added, bad };
  });
}
