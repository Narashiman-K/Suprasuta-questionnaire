// The browser extension's own door into the app. It is opened with a short code that only the signed-in person sees, it reaches a few addresses only
// (shared/companion.ts lists them), and it can be closed again at any moment. Its pass is not a sign-in: it never works as one.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { EXTENSIONS, opens } from '../shared/companion.ts';
import { planned } from '../shared/habits.ts';
import type { Access } from './admin.ts';
import type { Db } from './db.ts';
import { sha, token } from './secrets.ts';
import type { Study } from './study.ts';
import { dayOf } from './tasks.ts';
class No extends Error { statusCode: number; constructor(m: string, s = 400) { super(m); this.statusCode = s; } }
const MARK = 'ext:', YEAR = 365 * 86_400_000, MINUTES = 5, TRIES = 5, PAIR = '/api/companion/pair';

export class Door {
  #codes = new Map<string, { code: string; until: number }>(); #wrong = 0; db: Db; constructor(db: Db) { this.db = db; }
  code(profile: string) { const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0'), until = Date.now() + MINUTES * 60_000; this.#wrong = 0; this.#codes.set(profile, { code, until }); return { code, until }; }
  /** Every code is good for one try that is right and for few that are wrong. */
  pair(given: string) {
    const hit = [...this.#codes].find(([, c]) => c.until > Date.now() && c.code === given); if (!hit) { if (++this.#wrong >= TRIES) this.#codes.clear(); throw new No(this.#codes.size ? 'That code is not right.' : 'This code no longer works. Please ask the app for a new one.', 403); }
    this.#codes.delete(hit[0]); const t = token(); this.db.insert('logins', { token_hash: MARK + sha(t), profile_id: hit[0], expires_at: Date.now() + YEAR }); return { token: t, name: this.db.one('SELECT name FROM profiles WHERE id=?', hit[0])!.name as string };
  }
  /** Null when this is not a call from an extension. Otherwise the person it may speak for, or the reason why not. */
  knock(req: FastifyRequest): { profile: string | null } | { status: number; error: string } | null {
    const at = req.url.split('?')[0], pass = /^Bearer ([\w-]{20,200})$/.exec(String(req.headers.authorization ?? ''))?.[1]; if (!pass && at !== PAIR) return null;
    const o = req.headers.origin, refused = { status: 403, error: 'Request refused.' }; if (o ? !EXTENSIONS.some((x) => o === `chrome-extension://${x}`) : req.method !== 'GET') return refused; if (req.method !== 'GET' && req.headers['x-suprasuta'] !== '1') return refused;
    if (at === PAIR) return req.method === 'POST' ? { profile: null } : refused; if (!opens(req.method, at)) return refused;
    const l = this.db.one('SELECT profile_id, expires_at FROM logins WHERE token_hash=? AND expires_at>?', MARK + sha(pass!), Date.now()); if (!l) return { status: 401, error: 'This browser is not connected any more. Please connect it again.' };
    if (l.expires_at < Date.now() + YEAR / 2) this.db.run('UPDATE logins SET expires_at=? WHERE token_hash=?', Date.now() + YEAR, MARK + sha(pass!)); return { profile: l.profile_id as string };
  }
  count(profile: string) { return Number(this.db.one(`SELECT count(*) n FROM logins WHERE profile_id=? AND token_hash LIKE '${MARK}%' AND expires_at>?`, profile, Date.now())!.n); }
  close(profile: string, req?: FastifyRequest) { const pass = req && /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1]; if (pass) this.db.run('DELETE FROM logins WHERE token_hash=?', MARK + sha(pass)); else this.db.run(`DELETE FROM logins WHERE profile_id=? AND token_hash LIKE '${MARK}%'`, profile); }
}

export function companionRoutes(app: FastifyInstance, d: { db: Db; door: Door; study: Study; access: Access; version: string; port: number; addText: (profile: string, title: string, text: string, mode: string) => Promise<{ id: string; note?: string }> }) {
  const { db, door, study, access } = d, today = () => dayOf(study.clock());
  // ---- used by the app's own window only
  app.get('/api/companion/links', async (req) => ({ links: door.count(req.profile), /** The extension looks at the usual address only. */ found: d.port === 4780 || !!process.env.SQ_TEST }));
  app.post('/api/companion/code', async (req) => door.code(req.profile));
  app.post('/api/companion/end', async (req) => { door.close(req.profile, req); return { ok: true }; });
  // ---- used by the extension
  app.post('/api/companion/pair', async (req) => { const b = z.object({ code: z.string().max(20) }).parse(req.body); return door.pair(b.code.replace(/\D/g, '')); });
  /** Everything its small window shows, in one answer, and only the parts this person uses. */
  app.get('/api/companion', async (req) => {
    const p = req.profile, on = access.of(p).on, t = today(), now = new Date(study.clock()).toISOString();
    const open = !on.todo ? [] : db.all("SELECT id, title, due, important, my_day FROM tasks WHERE profile_id=? AND kind='task' AND done_at IS NULL ORDER BY rank, at", p).map((r) => ({ id: r.id as string, title: r.title as string, due: r.due as string | null, important: !!r.important, today: r.my_day === t || (!!r.due && r.due <= t) }));
    const habits = !on.habits ? [] : db.all('SELECT * FROM habits WHERE profile_id=? AND ended IS NULL ORDER BY at', p).filter((h) => planned(h as any, t)).map((h) => ({ id: h.id as string, name: h.name as string, kind: h.kind as string, done: !!db.one('SELECT 1 x FROM habit_log WHERE habit_id=? AND day=?', h.id, t) }));
    const due = on.learn ? Number(db.one('SELECT count(*) n FROM schedule s JOIN concepts c ON c.id=s.concept_id JOIN documents d ON d.id=c.document_id WHERE d.profile_id=? AND s.due<=?', p, now)!.n) : 0;
    return { app: 'Suprasuta Questionnaire', version: d.version, name: db.one('SELECT name FROM profiles WHERE id=?', p)!.name, today: t, parts: { learn: on.learn, upload: on.learn && on.upload, todo: on.todo, habits: on.habits }, due, ready: due ? study.waiting(p) : 0, tasks: [...open.filter((x) => x.today), ...open.filter((x) => !x.today)].slice(0, 30), open: open.length, habits };
  });
  /** The next idea that is due, with a question that is already written, exactly as Revise in the app would ask it. No new question is asked of an AI from here. */
  app.post('/api/companion/next', async (req) => { const b = z.object({ exclude: z.array(z.string().max(60)).max(200).default([]) }).parse(req.body), r = study.next(req.profile, { scope: 'review', difficulty: 'adaptive', exclude: b.exclude }); return { question: r.question ? study.forAsking(r.question) : null }; });
  app.post('/api/companion/page', async (req) => { const b = z.object({ title: z.string().trim().max(200), text: z.string().trim().min(200, 'There is too little text on this page to learn from.').max(1_500_000), mode: z.enum(['cloud', 'private', 'builtin']) }).safeParse(req.body); if (!b.success) throw new No(b.error.issues[0].message); 
    const { title, text, mode } = b.data; return d.addText(req.profile, title, text, mode === 'private' && !(await study.useAi(req.profile, 'private')) ? 'builtin' : mode); }); // without Ollama, simple questions are made at once; the page still leaves this computer in neither case
}
