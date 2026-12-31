// The Admin Control Centre. An administrator is not a learner: a separate name and password, a session that lives in memory only,
// and no way to read anybody's books, answers or marks from here. Every change is written to a history and can be taken back.
// Who may do what:  owner: everything, also other administrators.  manager: features, audiences and people.  viewer: look only.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AUDIENCES, FEATURES, blocked, isFeature, nameOf, resolve, type Effect, type Policy } from '../shared/features.ts';
import { newId, type Db, type Row } from './db.ts';
import { makeCode, readCode } from './key-share.ts';
import { checkPassword, hashPassword, sha, token } from './secrets.ts';

class Refused extends Error { statusCode: number; constructor(m: string, status = 400) { super(m); this.statusCode = status; } }
export const IDLE = 30 * 60_000;
const ROLES = ['viewer', 'manager', 'owner'] as const; type Role = (typeof ROLES)[number];

/** Answers one question for the whole app: may this person use this feature? */
export class Access {
  db: Db; constructor(db: Db) { this.db = db; }
  everybody(): Policy { return Object.fromEntries(this.db.all('SELECT key, value FROM policy').map((r) => [r.key, r.value])); }
  person(profile: string): Policy { return Object.fromEntries(this.db.all('SELECT key, value FROM policy_person WHERE profile_id=?', profile).map((r) => [r.key, r.value])); }
  /** What the person said they are here for, or null when they were never asked. */
  mine(profile: string): string[] | null { const r = this.db.one("SELECT value FROM settings WHERE profile_id=? AND key='purposes'", profile); try { const v = r && JSON.parse(r.value); return Array.isArray(v) ? v : null; } catch { return null; } }
  /** The parts this person has switched on or off for themselves in Settings. */
  parts(profile: string): Policy { const r = this.db.one("SELECT value FROM settings WHERE profile_id=? AND key='parts'", profile); try { const v = r && JSON.parse(r.value); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
  of(profile: string | null): Effect { return profile ? resolve(this.everybody(), this.person(profile), this.mine(profile) ?? [], this.parts(profile)) : resolve(this.everybody()); }
  can(profile: string | null, feature: string) { return this.of(profile).on[feature] === true; }
  /** A sentence when an address is switched off, or null. */
  stops(profile: string | null, method: string, path: string): string | null { const x = this.of(profile), f = blocked(x.on, method, path); return f ? (x.may[f] ? `You have hidden “${nameOf(f)}”. You can show it again in Settings.` : off(f)) : null; }
}
export const off = (feature: string) => `“${nameOf(feature)}” is switched off by your administrator.`;

export function adminRoutes(app: FastifyInstance, d: { db: Db; access: Access; clock: () => number; who: (req: FastifyRequest) => string | null }) {
  const { db, access, clock } = d, iso = () => new Date(clock()).toISOString();
  const live = new Map<string, { id: string; until: number }>(), tries = new Map<string, { n: number; until: number }>();
  const Password = z.string().min(10).max(200), Name = z.string().trim().min(1).max(60);
  const strong = (p: string) => { if (!Password.safeParse(p).success) throw new Refused('Use at least 10 characters for an administrator password.'); return p; };
  const there = () => !!db.one('SELECT 1 x FROM admins');
  const note = (x: { actor: string; action: string; target?: string; who?: string; key?: string; before?: string | null; after?: string | null; reason?: string }) => { const id = newId(); db.insert('audit', { id, at: iso(), actor: x.actor, action: x.action, target: x.target ?? '', who: x.who ?? null, key: x.key ?? null, before: x.before ?? null, after: x.after ?? null, reason: x.reason ?? '', undone: 0 }); return id; };
  const begin = (a: Row) => { const t = token(); for (const [k, v] of live) if (v.until < clock()) live.delete(k); live.set(sha(t), { id: a.id, until: clock() + IDLE }); return { token: t, name: a.name, role: a.role, minutes: IDLE / 60_000 }; };
  /** Who is asking, and are they allowed to? Each request keeps the session awake for another half hour. */
  const need = (req: FastifyRequest, role: Role): Row => {
    const s = live.get(sha(String(req.headers['x-suprasuta-admin'] ?? ''))), a = s && s.until > clock() ? db.one('SELECT * FROM admins WHERE id=?', s.id) : null;
    if (!s || !a) throw new Refused('Please sign in as administrator again.', 401);
    if (ROLES.indexOf(a.role) < ROLES.indexOf(role)) throw new Refused(role === 'owner' ? 'Only an owner may do this.' : 'You may look at everything here, but not change it.', 403);
    s.until = clock() + IDLE; return a;
  };
  /** Wrong tries cost a growing wait, counted for each name. */
  const guarded = async (name: string, check: () => Promise<Row | null>) => {
    const k = name.toLowerCase(), t = tries.get(k); if (t && t.until > clock()) throw new Refused(`Too many wrong tries. Wait ${Math.ceil((t.until - clock()) / 1000)} seconds.`, 429);
    const a = await check(); if (a) { tries.delete(k); return a; }
    const n = (t?.n ?? 0) + 1; tries.set(k, { n, until: n >= 5 ? clock() + Math.min(600_000, 15_000 * 2 ** (n - 5)) : 0 }); if (n === 5 && db.one('SELECT 1 x FROM admins WHERE name=?', name)) note({ actor: name, action: 'Five wrong passwords' });
    throw new Refused('The name or password is not right.', 401);
  };
  const newcomer = async (name: string, password: string, role: Role) => { if (db.one('SELECT 1 x FROM admins WHERE name=? COLLATE NOCASE', name)) throw new Refused('That administrator name is already used.'); const code = makeCode(), a = { id: newId(), name, role, pass_hash: await hashPassword(strong(password)), code_hash: sha(readCode(code)!), at: iso() }; db.insert('admins', a); return { a, code }; };
  const lastOwner = (id: string) => db.one("SELECT count(*) n FROM admins WHERE role='owner' AND id<>?", id)!.n === 0;

  app.get('/api/admin/state', async () => ({ there: there() }));
  // The first administrator. Only somebody who is signed in here and knows that profile's password can set this up, and only once.
  app.post('/api/admin/setup', async (req) => {
    const b = z.object({ name: Name, password: z.string().max(200), mine: z.string().max(200).default('') }).parse(req.body), me = d.who(req); if (!me) throw new Refused('Sign in to your own profile first.', 401);
    if (there()) throw new Refused('There is already an administrator here.', 409); const p = db.one('SELECT * FROM profiles WHERE id=?', me)!; strong(b.password);
    if (p.pass_hash) await guarded(`setup ${p.name}`, async () => ((await checkPassword(b.mine, p.pass_hash)) ? p : null)).catch((e) => { throw e.statusCode === 401 ? new Refused('The password of your own profile is not right.', 401) : e; });
    if (p.pass_hash && b.mine === b.password) throw new Refused('Choose a different password from the one of your own profile.');
    if (there()) throw new Refused('There is already an administrator here.', 409); const { a, code } = await newcomer(b.name, b.password, 'owner'); note({ actor: a.name, action: 'Admin control set up' }); return { ...begin(a), code };
  });
  app.post('/api/admin/login', async (req) => { const b = z.object({ name: z.string().max(60), password: z.string().max(200) }).parse(req.body), a = await guarded(b.name.trim(), async () => { const x = db.one('SELECT * FROM admins WHERE name=? COLLATE NOCASE', b.name.trim()); return (await checkPassword(b.password, x?.pass_hash ?? null)) ? x! : null; }); note({ actor: a.name, action: 'Signed in' }); return begin(a); });
  app.post('/api/admin/recover', async (req) => {
    const b = z.object({ name: z.string().max(60), code: z.string().max(80), password: z.string().max(200) }).parse(req.body); strong(b.password);
    const a = await guarded(b.name.trim(), async () => { const x = db.one('SELECT * FROM admins WHERE name=? COLLATE NOCASE', b.name.trim()), c = readCode(b.code); return x && c && sha(c) === x.code_hash ? x : null; }).catch((e) => { throw e.statusCode === 401 ? new Refused('The name or recovery code is not right.', 401) : e; });
    const code = makeCode(); db.run('UPDATE admins SET pass_hash=?, code_hash=? WHERE id=?', await hashPassword(b.password), sha(readCode(code)!), a.id); for (const [k, v] of live) if (v.id === a.id) live.delete(k); note({ actor: a.name, action: 'New password set with the recovery code' }); return { ...begin(a), code };
  });
  app.post('/api/admin/logout', async (req) => { live.delete(sha(String(req.headers['x-suprasuta-admin'] ?? ''))); return { ok: true }; });

  // ---------- what the control centre shows. Names and switches, never what somebody learns.
  app.get('/api/admin', async (req) => {
    const me = need(req, 'viewer'), every = access.everybody(), all = resolve(every);
    return { me: { name: me.name, role: me.role }, everybody: { set: every, ...all }, features: FEATURES, audiences: AUDIENCES.map(({ id, name, about }) => ({ id, name, about })),
      people: db.all('SELECT id, name, created_at FROM profiles ORDER BY name COLLATE NOCASE').map((p) => { const set = access.person(p.id), r = resolve(every, set, access.mine(p.id) ?? []); return { id: p.id, name: p.name, since: p.created_at, set, ...r }; }),
      admins: db.all('SELECT id, name, role, at FROM admins ORDER BY at') };
  });
  const label = (who: string | null) => (who ? db.one('SELECT name FROM profiles WHERE id=?', who)?.name : 'Everybody');
  const value = (who: string | null, key: string) => (who ? access.person(who) : access.everybody())[key] ?? null;
  const put = (who: string | null, key: string, v: string | null) => { if (who) { if (v === null) db.run('DELETE FROM policy_person WHERE profile_id=? AND key=?', who, key); else db.run('INSERT INTO policy_person VALUES(?,?,?,?) ON CONFLICT(profile_id,key) DO UPDATE SET value=excluded.value, at=excluded.at', who, key, v, iso()); } else if (v === null) db.run('DELETE FROM policy WHERE key=?', key); else db.run('INSERT INTO policy VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, at=excluded.at', key, v, iso()); };
  app.put('/api/admin/policy', async (req) => {
    const me = need(req, 'manager'), b = z.object({ who: z.string().max(60).nullable(), key: z.string().max(40), value: z.string().max(40).nullable(), reason: z.string().trim().max(300).default('') }).parse(req.body);
    if (b.who && !label(b.who)) throw new Refused('That person is not here any more.', 404); const f = FEATURES.find((x) => x.id === b.key);
    if (b.key === 'audience' ? b.value !== null && !AUDIENCES.some((a) => a.id === b.value) : !isFeature(b.key) || (b.value !== null && !['on', 'off'].includes(b.value))) throw new Refused('That setting is not known.');
    if (b.who && f?.all) throw new Refused('This can only be set for everybody.'); const before = value(b.who, b.key); if (before === b.value) return { ok: true };
    db.tx(() => { put(b.who, b.key, b.value); note({ actor: me.name, action: b.key === 'audience' ? 'Audience' : nameOf(b.key), target: label(b.who), who: b.who ?? '', key: b.key, before, after: b.value, reason: b.reason }); }); return { ok: true };
  });
  app.get('/api/admin/history', async (req) => { need(req, 'viewer'); return db.all('SELECT * FROM audit ORDER BY at DESC, rowid DESC LIMIT 300').map((r) => ({ id: r.id, at: r.at, actor: r.actor, action: r.action, target: r.target, before: r.before, after: r.after, reason: r.reason, undone: !!r.undone, setting: r.key !== null, audience: r.key === 'audience', can: r.key !== null && !r.undone && (r.who === '' || !!label(r.who)) && value(r.who || null, r.key) === r.after })); });
  // Taking a change back is a change of its own. It only works while nothing newer has replaced it.
  app.post('/api/admin/history/:id/undo', async (req) => {
    const me = need(req, 'manager'), r = db.one('SELECT * FROM audit WHERE id=?', (req.params as any).id); if (!r || r.key === null) throw new Refused('There is nothing to take back here.', 404); const who = r.who || null;
    if (r.undone || (who && !label(who)) || value(who, r.key) !== r.after) throw new Refused('This was changed again since then, so it cannot simply be taken back.', 409);
    db.tx(() => { put(who, r.key, r.before); db.run('UPDATE audit SET undone=1 WHERE id=?', r.id); note({ actor: me.name, action: r.action, target: r.target, who: r.who, key: r.key, before: r.after, after: r.before, reason: 'Taken back' }); }); return { ok: true };
  });
  // ---------- people and administrators
  app.post('/api/admin/people', async (req) => { const me = need(req, 'manager'), b = z.object({ name: Name, password: z.string().max(200), audience: z.string().max(40).nullable().default(null) }).parse(req.body); if (b.password.length < 8) throw new Refused('Use at least 8 characters for a first password.'); if (b.audience && !AUDIENCES.some((a) => a.id === b.audience)) throw new Refused('That audience is not known.'); if (db.one('SELECT 1 x FROM profiles WHERE name=? COLLATE NOCASE', b.name)) throw new Refused('That profile name is already used.'); const id = newId(), pass_hash = await hashPassword(b.password); db.tx(() => { db.insert('profiles', { id, name: b.name, pass_hash, created_at: iso() }); if (b.audience) put(id, 'audience', b.audience); note({ actor: me.name, action: 'Person added', target: b.name }); }); return { id }; });
  app.post('/api/admin/admins', async (req) => { const me = need(req, 'owner'), b = z.object({ name: Name, password: z.string().max(200), role: z.enum(ROLES) }).parse(req.body), { a, code } = await newcomer(b.name, b.password, b.role); note({ actor: me.name, action: `Administrator added as ${b.role}`, target: a.name }); return { id: a.id, code }; });
  app.delete('/api/admin/admins/:id', async (req) => { const me = need(req, 'owner'), a = db.one('SELECT * FROM admins WHERE id=?', (req.params as any).id); if (!a) throw new Refused('That administrator is not here any more.', 404); if (lastOwner(a.id)) throw new Refused('This is the last owner. Add another owner first, or remove admin control altogether.'); db.run('DELETE FROM admins WHERE id=?', a.id); note({ actor: me.name, action: 'Administrator removed', target: a.name }); return { ok: true }; });
  app.post('/api/admin/password', async (req) => { const me = need(req, 'viewer'), b = z.object({ current: z.string().max(200), next: z.string().max(200) }).parse(req.body); strong(b.next); await guarded(me.name, async () => ((await checkPassword(b.current, me.pass_hash)) ? me : null)); db.run('UPDATE admins SET pass_hash=? WHERE id=?', await hashPassword(b.next), me.id); const now = sha(String(req.headers['x-suprasuta-admin'])); for (const [k, v] of live) if (v.id === me.id && k !== now) live.delete(k); note({ actor: me.name, action: 'Password changed' }); return { ok: true }; });
  // Ends admin control in this learning folder: every switch goes, everybody has everything again. The history stays.
  app.post('/api/admin/remove', async (req) => { const me = need(req, 'owner'), b = z.object({ password: z.string().max(200) }).parse(req.body); await guarded(me.name, async () => ((await checkPassword(b.password, me.pass_hash)) ? me : null)); db.tx(() => { db.run('DELETE FROM policy'); db.run('DELETE FROM policy_person'); db.run('DELETE FROM admins'); note({ actor: me.name, action: 'Admin control removed' }); }); live.clear(); return { ok: true }; });
}
