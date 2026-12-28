// The to-do list: tasks, lists, repeats and reminders. Dates are the learner's own calendar days (yyyy-mm-dd); reminder times are exact moments.
import type { FastifyInstance } from 'fastify';
import { execFile } from 'node:child_process';
import { z } from 'zod';
import { planned } from '../shared/habits.ts';
import { newId, type Db, type Row } from './db.ts';
import { NotFound } from './study.ts';
class Wrong extends Error { statusCode = 400; }

export const REPEATS = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const, EVENTS = ['brain', 'focus', 'open'] as const;
type Repeat = (typeof REPEATS)[number];
const two = (n: number) => String(n).padStart(2, '0');
/** The calendar day at a moment, on this computer's clock. */
export const dayOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const utc = (day: string) => Date.parse(day + 'T00:00:00Z'), DAY = 86_400_000, days = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);
/** The next time a repeating task falls due: after both its last date and today. `anchor` keeps "the 31st" from drifting after a short month. */
export function nextDue(due: string, repeat: Repeat, today: string, anchor = Number(due.slice(8))): string {
  let d = due;
  for (let i = 0; i < 5000; i++) {
    if (repeat === 'monthly' || repeat === 'yearly') { const [y, m] = d.split('-').map(Number), n = y * 12 + (m - 1) + (repeat === 'monthly' ? 1 : 12), ny = Math.floor(n / 12), nm = n % 12; d = `${ny}-${two(nm + 1)}-${two(Math.min(anchor, new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()))}`; }
    else { d = new Date(utc(d) + (repeat === 'weekly' ? 7 : 1) * DAY).toISOString().slice(0, 10); if (repeat === 'weekdays' && [0, 6].includes(new Date(utc(d)).getUTCDay())) continue; }
    if (d > today) return d;
  }
  return d;
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(utc(s)) && new Date(utc(s)).toISOString().startsWith(s), 'That is not a real date.');
const Fields = z.object({ title: z.string().trim().min(1).max(300), note: z.string().max(5000), list: z.string().max(60).nullable(), important: z.boolean(), myDay: z.boolean(), due: day.nullable(), remindAt: z.iso.datetime().nullable(), remindOn: z.enum(EVENTS).nullable(), repeat: z.enum(REPEATS).nullable(), steps: z.array(z.object({ text: z.string().trim().min(1).max(300), done: z.boolean() })).max(50), parent: z.string().max(60).nullable(), state: z.enum(['todo', 'doing']) });
const In = Fields.partial()
  .extend({ title: Fields.shape.title, kind: z.enum(['task', 'story', 'epic']).default('task') }), Patch = Fields.partial().extend({ done: z.boolean().optional(), seen: z.literal(true).optional(), before: z.string().max(60).nullable().optional() }); // before: the card it is dropped in front of, or null for the end
// `ringing`: 0 waiting, 1 showing now, 2 seen
const out = (r: Row, today: string) => ({ id: r.id, title: r.title, note: r.note, list: r.list_id, important: !!r.important, myDay: r.my_day === today, wasMyDay: !!r.my_day && r.my_day < today, due: r.due, remindAt: r.ringing === 2 ? null : r.remind_at, remindOn: r.ringing === 2 ? null : r.remind_on, ringing: r.ringing === 1, repeat: r.repeat, steps: JSON.parse(r.steps), doneAt: r.done_at, at: r.at, state: r.state, rank: r.rank, parent: r.parent_id, epic: r.epic_id ?? null, path: [r.p2, r.p1].filter(Boolean).join(' › ') });
const WITH = "SELECT t.*, p.title p1, g.title p2, CASE WHEN p.kind='epic' THEN p.id ELSE g.id END epic_id FROM tasks t LEFT JOIN tasks p ON p.id=t.parent_id LEFT JOIN tasks g ON g.id=p.parent_id";

export function taskRoutes(app: FastifyInstance, db: Db, clock: () => number, reminders: Reminders) {
  const own = (p: string, id: string) => { const r = db.one('SELECT * FROM tasks WHERE id=? AND profile_id=?', id, p); if (!r) throw new NotFound('That task is not here any more.'); return r; };
  const list = (p: string, id: string | null | undefined) => { if (id && !db.one('SELECT 1 x FROM task_lists WHERE id=? AND profile_id=?', id, p)) throw new NotFound('That list is not here any more.'); return id ?? null; };
  const set = (id: string, x: Row) => { const k = Object.keys(x); if (k.length) db.run(`UPDATE tasks SET ${k.map((y) => y + '=?').join(',')} WHERE id=?`, ...(Object.values(x) as any[]), id); };
  // A story may sit in an epic; a task may sit in a story or straight in an epic. Nothing else, so there can be no loops.
  const parentOf = (p: string, kind: string, id: string | null) => { if (!id) return null; const k = own(p, id).kind; if (!(kind === 'task' ? ['story', 'epic'] : kind === 'story' ? ['epic'] : []).includes(k)) throw new Wrong(kind === 'epic' ? 'An epic is the top level.' : 'That does not fit there. Tasks go into stories, and stories go into epics.'); return id; };
  const place = (p: string, id: string, state: string, before: string | null) => { const ids = db.all("SELECT id FROM tasks WHERE profile_id=? AND kind='task' AND done_at IS NULL AND state=? AND id<>? ORDER BY rank, at", p, state, id).map((x) => x.id as string), i = before ? ids.indexOf(before) : -1; ids.splice(i < 0 ? ids.length : i, 0, id); ids.forEach((x, n) => db.run('UPDATE tasks SET rank=? WHERE id=?', n + 1, x)); };
  const last = (p: string) => Number(db.one('SELECT coalesce(max(rank),0) n FROM tasks WHERE profile_id=?', p)!.n) + 1;
  const columns = (p: string, b: z.infer<typeof Patch>, kind: string) => {
    const c: Row = {}, today = dayOf(clock()); if (b.parent !== undefined) c.parent_id = parentOf(p, kind, b.parent); if (b.state !== undefined) c.state = b.state;
    if (b.title !== undefined) c.title = b.title; if (b.note !== undefined) c.note = b.note; if (b.list !== undefined) c.list_id = list(p, b.list); if (b.important !== undefined) c.important = +b.important; if (b.myDay !== undefined) c.my_day = b.myDay ? today : null;
    if (b.due !== undefined) { c.due = b.due; c.anchor = b.due ? Number(b.due.slice(8)) : null; } if (b.repeat !== undefined) c.repeat = b.repeat; if (b.steps !== undefined) c.steps = JSON.stringify(b.steps);
    if (b.remindAt !== undefined) { c.remind_at = b.remindAt && new Date(b.remindAt).toISOString(); c.ringing = 0; c.told = 0; } if (b.remindOn !== undefined) { c.remind_on = b.remindOn; c.ringing = 0; c.told = 0; } if (b.seen) c.ringing = 2;
    return c;
  };
  app.get('/api/tasks', async (req) => {
    const today = dayOf(clock()), t = (rest: string) => db.all(`${WITH} WHERE t.profile_id=? AND t.kind='task' AND ${rest}`, req.profile).map((r) => out(r, today));
    const count = db.all("SELECT CASE WHEN p.kind='epic' THEN NULL ELSE p.id END story, CASE WHEN p.kind='epic' THEN p.id ELSE p.parent_id END epic, count(*) n, count(t.done_at) d FROM tasks t JOIN tasks p ON p.id=t.parent_id WHERE t.profile_id=? AND t.kind='task' GROUP BY p.id", req.profile);
    const groups = db.all("SELECT id, kind, title, note, parent_id parent, done_at doneAt FROM tasks WHERE profile_id=? AND kind<>'task' ORDER BY rank, at", req.profile).map((g) => { const c = count.filter((x) => (g.kind === 'epic' ? x.epic : x.story) === g.id); return { ...g, total: c.reduce((s, x) => s + x.n, 0), done: c.reduce((s, x) => s + x.d, 0) }; });
    return { today, groups, lists: db.all('SELECT id, name FROM task_lists WHERE profile_id=? ORDER BY at', req.profile), open: t('t.done_at IS NULL ORDER BY t.rank, t.at'), done: t('t.done_at IS NOT NULL ORDER BY t.done_at DESC LIMIT 200') };
  });
  app.get('/api/tasks/ringing', async (req) => { const today = dayOf(clock()); reminders.tick(); return { held: reminders.held(req.profile), habits: db.all('SELECT id, name, tiny FROM habits h WHERE profile_id=? AND told=? AND ended IS NULL AND coalesce(seen,\'\')<>? AND NOT EXISTS(SELECT 1 FROM habit_log l WHERE l.habit_id=h.id AND l.day=?)', req.profile, today, today, today), tasks: db.all(`${WITH} WHERE t.profile_id=? AND t.done_at IS NULL AND t.ringing=1 ORDER BY t.important DESC, t.remind_at`, req.profile).map((r) => out(r, today)) }; });
  app.post('/api/tasks', async (req) => {
    const b = In.parse(req.body), c = columns(req.profile, b, b.kind), id = newId(); if (c.repeat && !c.due) { c.due = dayOf(clock()); c.anchor = Number(c.due.slice(8)); }
    db.insert('tasks', { id, profile_id: req.profile, at: new Date(clock()).toISOString(), kind: b.kind, rank: last(req.profile), ...c } as any); return { id };
  });
  app.patch('/api/tasks/:id', async (req) => {
    const r = own(req.profile, (req.params as any).id), b = Patch.parse(req.body), c = columns(req.profile, b, r.kind); if (c.repeat && !(c.due ?? r.due)) { c.due = dayOf(clock()); c.anchor = Number(c.due.slice(8)); }
    db.tx(() => { set(r.id, c); if (b.done === true && !r.done_at) finish(own(req.profile, r.id)); if (b.done === false && r.done_at) reopen(r); const n = own(req.profile, r.id); if (!n.done_at && r.kind === 'task' && (b.before !== undefined || (b.state && b.state !== r.state))) place(req.profile, r.id, n.state, b.before ?? null); }); return { ok: true };
  });
  // Finishing a repeating task makes the next one. Taking the tick back removes that next one again, unless it has been finished too.
  const finish = (r: Row) => {
    let next: string | null = null;
    if (r.repeat && r.due) { next = newId(); const due = nextDue(r.due, r.repeat, dayOf(clock()), r.anchor ?? undefined); let at: string | null = null; if (r.remind_at) { const d = new Date(r.remind_at); d.setDate(d.getDate() + days(r.due, due)); at = d.toISOString(); }
      db.insert('tasks', { ...r, id: next, due, remind_at: at, my_day: null, state: 'todo', rank: last(r.profile_id), ringing: 0, told: 0, next_id: null, done_at: null, at: new Date(clock()).toISOString(), steps: JSON.stringify(JSON.parse(r.steps).map((s: any) => ({ ...s, done: false }))) } as any); }
    set(r.id, { done_at: new Date(clock()).toISOString(), ringing: r.ringing ? 2 : 0, next_id: next });
  };
  const reopen = (r: Row) => { if (r.next_id) db.run('DELETE FROM tasks WHERE id=? AND done_at IS NULL', r.next_id); set(r.id, { done_at: null, next_id: null }); };
  // Deleting an epic or a story keeps what is inside, one level up, unless the learner asks for everything to go.
  app.delete('/api/tasks/:id', async (req) => {
    const r = own(req.profile, (req.params as any).id), all = (req.query as any).all === '1';
    db.tx(() => { if (all) db.run('WITH RECURSIVE x(id) AS (SELECT ? UNION SELECT t.id FROM tasks t JOIN x ON t.parent_id=x.id) DELETE FROM tasks WHERE id IN (SELECT id FROM x)', r.id); else { db.run('UPDATE tasks SET parent_id=? WHERE parent_id=?', r.parent_id, r.id); db.run('DELETE FROM tasks WHERE id=?', r.id); } }); return { ok: true };
  });
  app.post('/api/tasks/event', async (req) => { const { event } = z.object({ event: z.enum(EVENTS) }).parse(req.body); return { rang: Number(db.run('UPDATE tasks SET ringing=1, told=1 WHERE profile_id=? AND remind_on=? AND ringing=0 AND done_at IS NULL AND (due IS NULL OR due<=?)', req.profile, event, dayOf(clock())).changes) }; });
  const Name = z.object({ name: z.string().trim().min(1).max(60) });
  app.post('/api/task-lists', async (req) => { const { name } = Name.parse(req.body), id = newId(); db.insert('task_lists', { id, profile_id: req.profile, name, at: new Date(clock()).toISOString() }); return { id }; });
  app.put('/api/task-lists/:id', async (req) => { const id = (req.params as any).id; list(req.profile, id); db.run('UPDATE task_lists SET name=? WHERE id=?', Name.parse(req.body).name, id); return { ok: true }; });
  app.delete('/api/task-lists/:id', async (req) => { const id = (req.params as any).id; list(req.profile, id); db.run('DELETE FROM task_lists WHERE id=?', id); return { ok: true }; }); // its tasks stay, without a list
}

/** Watches the clock. Reminders wait while a focus session is running, unless the task is starred. */
export class Reminders {
  #t: NodeJS.Timeout | null = null; db: Db; clock: () => number; show: (title: string, body: string) => void;
  constructor(db: Db, clock: () => number, show: (title: string, body: string) => void = () => {}) { this.db = db; this.clock = clock; this.show = show; }
  start(ms = 10_000) { this.#t = setInterval(() => { try { this.tick(); } catch (e) { console.error('Reminders:', (e as Error).message); } }, ms); this.#t.unref(); }
  stop() { if (this.#t) clearInterval(this.#t); }
  held(profile: string) { const f = this.db.one('SELECT started_at, planned FROM focus WHERE profile_id=? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1', profile), t = this.clock(); return !!f && t < Date.parse(f.started_at) + (f.planned + 5) * 60_000; }
  #may(p: string) { return !!this.db.one('SELECT 1 x FROM logins WHERE profile_id=? AND expires_at>?', p, this.clock()) && this.db.one("SELECT value FROM settings WHERE profile_id=? AND key='toasts'", p)?.value !== 'false'; }
  tick() {
    const now = new Date(this.clock()).toISOString();
    this.db.run('UPDATE tasks SET ringing=1 WHERE ringing=0 AND done_at IS NULL AND remind_at IS NOT NULL AND remind_at<=?', now);
    // Habits with a time: once that day, if not done yet, and not hours late.
    const day = dayOf(this.clock()), d = new Date(this.clock()), at = `${two(d.getHours())}:${two(d.getMinutes())}`, late = `${two(Math.max(0, d.getHours() - 3))}:${two(d.getMinutes())}`; for (const h of this.db.all('SELECT * FROM habits h WHERE remind IS NOT NULL AND remind<=? AND remind>=? AND ended IS NULL AND coalesce(told,\'\')<>? AND NOT EXISTS(SELECT 1 FROM habit_log l WHERE l.habit_id=h.id AND l.day=?)', at, late, day, day)) if (planned(h as any, day) && !this.held(h.profile_id)) { this.db.run('UPDATE habits SET told=? WHERE id=?', day, h.id); if (this.#may(h.profile_id)) this.show(h.name, h.tiny && h.tiny !== h.name ? `Start small: ${h.tiny}` : h.cue); }
    // Windows shows a task only for people who are signed in here, so one person's list is not shown to another.
    const due = this.db.all("SELECT t.* FROM tasks t WHERE t.ringing=1 AND t.told=0 AND t.done_at IS NULL AND EXISTS(SELECT 1 FROM logins l WHERE l.profile_id=t.profile_id AND l.expires_at>?) AND NOT EXISTS(SELECT 1 FROM settings s WHERE s.profile_id=t.profile_id AND s.key='toasts' AND s.value='false')", this.clock()).filter((r) => r.important || !this.held(r.profile_id));
    for (const r of due) this.db.run('UPDATE tasks SET told=1 WHERE id=?', r.id);
    if (due.length > 3) this.show(`${due.length} reminders are waiting`, due.slice(0, 3).map((r) => r.title).join('\n')); else for (const r of due) this.show(r.title, r.note.split('\n')[0].slice(0, 120));
  }
}
/** A normal Windows notification. The words travel as environment variables, never as part of the command, so a task can not run anything. */
export const windowsNotice = (url: string) => (title: string, body: string) => {
  if (process.platform !== 'win32') return;
  const script = `$m=[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]; [void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom,ContentType=WindowsRuntime]; $x=New-Object Windows.Data.Xml.Dom.XmlDocument; $x.LoadXml('<toast activationType="protocol"><visual><binding template="ToastGeneric"><text/><text/><text placement="attribution">Suprasuta Questionnaire</text></binding></visual></toast>'); $x.DocumentElement.SetAttribute('launch',$env:SQ_LINK); $t=$x.GetElementsByTagName('text'); $t.Item(0).InnerText=$env:SQ_TITLE; $t.Item(1).InnerText=$env:SQ_BODY; $m::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show((New-Object Windows.UI.Notifications.ToastNotification $x))`;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, timeout: 20_000, env: { ...process.env, SQ_TITLE: title, SQ_BODY: body, SQ_LINK: `${url}/#todo` } }, (e) => { if (e) console.error('Windows could not show a reminder. It is still in the app.'); });
};
