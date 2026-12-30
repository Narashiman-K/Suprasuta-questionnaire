import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ALWAYS, AUDIENCES, FEATURES, resolve, rulesFor } from '../shared/features.ts';
import { Reminders } from '../server/tasks.ts';
import { ready, world } from './helpers.ts';

const PW = 'admin password 1';
async function control(w: Awaited<ReturnType<typeof world>>, make = true) {
  if (make) await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' });
  const r = await w.call('POST', '/api/admin/setup', { name: 'Narashiman', password: PW, mine: 'long enough' }); assert.equal(r.status, 200, JSON.stringify(r.body));
  const as = (t: string) => (m: string, u: string, b?: any) => w.call(m, u, b, { 'x-suprasuta-admin': t });
  return { admin: as(r.body.token), as, code: r.body.code as string, token: r.body.token as string };
}

test('features: every address of the app belongs to a feature or is on the short list that always works', () => {
  const dir = path.join(import.meta.dirname, '..', 'server'), seen: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) for (const m of readFileSync(path.join(dir, f), 'utf8').matchAll(/app\.(get|post|put|patch|delete)\('(\/api\/[^']+)'/g)) seen.push(`${m[1].toUpperCase()} ${m[2].replace(/:\w+/g, 'x')}`);
  assert.ok(seen.length > 120); const lost = seen.filter((a) => { const [m, u] = a.split(' '); return !rulesFor(m, u).length && !ALWAYS.some((r) => r.test(a)); }); assert.deepEqual(lost, []);
  for (const a of AUDIENCES) for (const f of a.on) assert.ok(FEATURES.some((x) => x.id === f), `${a.id}: ${f}`);
});
test('features: a person comes before everybody, everybody before the audience, and a part without its basis is off', () => {
  assert.ok(Object.values(resolve({}).on).every(Boolean), 'without an administrator everything works');
  const mind = resolve({ audience: 'mind' }); assert.equal(mind.on.learn, false); assert.equal(mind.on.puzzles, true); assert.equal(mind.on.cases, false);
  assert.equal(resolve({ audience: 'mind' }, { audience: 'everything' }).on.learn, true); assert.equal(resolve({ teach: 'off' }, { audience: 'everything' }).on.teach, false, 'a switch for everybody also holds for another audience');
  const one = resolve({ teach: 'off' }, { teach: 'on' }); assert.equal(one.on.teach, true); assert.match(one.why.teach, /this person/);
  const base = resolve({ learn: 'off' }, { teach: 'on' }); assert.equal(base.on.teach, false); assert.match(base.why.teach, /Needs/); assert.equal(resolve({}, { join: 'off' }).on.join, true, 'signing up is decided for everybody only');
  assert.equal(resolve({ audience: 'nonsense', teach: 'maybe' }).audience, 'everything');
});
test('admin: set up once, only by a signed-in person who knows their own password', async () => {
  const w = await world(); assert.equal((await w.call('POST', '/api/admin/setup', { name: 'X', password: PW })).status, 401); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' });
  assert.equal((await w.call('POST', '/api/admin/setup', { name: 'X', password: PW, mine: 'wrong' })).status, 401); assert.equal((await w.call('POST', '/api/admin/setup', { name: 'X', password: 'short', mine: 'long enough' })).status, 400); assert.equal((await w.call('GET', '/api/admin/state')).body.there, false);
  const c = await control(w, false); assert.match(c.code, /^([0-9A-Z]{4}-){5}[0-9A-Z]{4}$/); assert.equal((await w.call('POST', '/api/admin/setup', { name: 'Y', password: PW, mine: 'long enough' })).status, 409); assert.equal((await w.call('GET', '/api/session')).body.admin, true);
  const all = JSON.stringify(w.db.all('SELECT * FROM admins')) + JSON.stringify(w.db.all('SELECT * FROM audit')); assert.ok(!all.includes(PW) && !all.includes(c.code) && !all.includes(c.code.replaceAll('-', '')) && !all.includes(c.token)); await w.close();
});
test('admin: nothing is shown or changed without a valid administrator session', async () => {
  const w = await world(), c = await control(w); const id = w.db.one('SELECT id FROM profiles')!.id;
  const tries: [string, string, any?][] = [['GET', '/api/admin'], ['PUT', '/api/admin/policy', { who: null, key: 'teach', value: 'off' }], ['GET', '/api/admin/history'], ['POST', '/api/admin/history/x/undo'], ['POST', '/api/admin/people', { name: 'B', password: 'long enough' }], ['POST', '/api/admin/admins', { name: 'B', password: PW, role: 'owner' }], ['DELETE', `/api/admin/admins/${id}`], ['POST', '/api/admin/password', { current: PW, next: PW + '2' }], ['POST', '/api/admin/remove', { password: PW }]];
  for (const [m, u, b] of tries) { assert.equal((await w.call(m, u, b)).status, 401, u); assert.equal((await c.as('made up')(m, u, b)).status, 401, u); }
  assert.equal((await w.call('GET', '/api/admin', undefined, { 'x-suprasuta-admin': c.token, origin: 'http://evil.example' })).status, 403); assert.equal((await w.call('PUT', '/api/admin/policy', { who: null, key: 'teach', value: 'off' }, { 'x-suprasuta-admin': c.token, 'x-suprasuta': '0' })).status, 403);
  assert.equal((await c.admin('GET', '/api/admin')).status, 200); let t = Date.now(); w.study.clock = () => t; const a = await w.call('POST', '/api/admin/login', { name: 'narashiman', password: PW }), me = c.as(a.body.token); t += 29 * 60_000; assert.equal((await me('GET', '/api/admin')).status, 200); t += 29 * 60_000; assert.equal((await me('GET', '/api/admin')).status, 200, 'work keeps it open'); t += 31 * 60_000; assert.equal((await me('GET', '/api/admin')).status, 401, 'half an hour of nothing ends it');
  const b = await w.call('POST', '/api/admin/login', { name: 'Narashiman', password: PW }); await c.as(b.body.token)('POST', '/api/admin/logout', {}); assert.equal((await c.as(b.body.token)('GET', '/api/admin')).status, 401); await w.close();
});
test('admin: wrong passwords cost a growing wait, and a recovery code works once', async () => {
  const w = await world(), c = await control(w); for (let i = 0; i < 5; i++) assert.equal((await w.call('POST', '/api/admin/login', { name: 'Narashiman', password: 'no' })).status, 401); assert.equal((await w.call('POST', '/api/admin/login', { name: 'Narashiman', password: PW })).status, 429, 'even the right one has to wait');
  let t = Date.now() + 700_000; w.study.clock = () => t; assert.equal((await w.call('POST', '/api/admin/recover', { name: 'Narashiman', code: '0000-0000-0000-0000-0000-0000', password: 'another password' })).status, 401); t += 700_000;
  const r = await w.call('POST', '/api/admin/recover', { name: 'Narashiman', code: c.code.toLowerCase().replaceAll('-', ' '), password: 'another password' }); assert.equal(r.status, 200); assert.notEqual(r.body.code, c.code); assert.equal((await w.call('POST', '/api/admin/recover', { name: 'Narashiman', code: c.code, password: 'a third password' })).status, 401); assert.equal((await w.call('POST', '/api/admin/login', { name: 'Narashiman', password: PW })).status, 401); assert.equal((await w.call('POST', '/api/admin/login', { name: 'Narashiman', password: 'another password' })).status, 200);
  assert.ok((await c.as(r.body.token)('GET', '/api/admin/history')).body.some((x: any) => x.action === 'Five wrong passwords')); await w.close();
});
test('admin: a switched-off part is refused at its address, not only hidden, and what was made stays', async () => {
  const w = await ready(), c = await control(w, false), set = (who: string | null, key: string, value: string | null) => c.admin('PUT', '/api/admin/policy', { who, key, value }), me = w.db.one("SELECT id FROM profiles WHERE name='Asha'")!.id;
  await w.call('POST', '/api/tasks', { title: 'Kept' }); const n = w.db.one('SELECT count(*) n FROM questions')!.n;
  await set(null, 'todo', 'off'); const no = await w.call('GET', '/api/tasks'); assert.equal(no.status, 403); assert.match(no.body.error, /To do and board.*switched off by your administrator/); assert.equal((await w.call('POST', '/api/task-lists/x/share', {})).status, 403); assert.equal((await w.call('GET', '/api/session')).body.features.sharing, false); assert.equal((await w.call('GET', '/api/overview')).status, 200);
  await set(me, 'todo', 'on'); assert.equal((await w.call('GET', '/api/tasks')).body.open.length, 1, 'an exception for one person, and the task is still there'); await set(me, 'todo', null);
  await set(null, 'learn', 'off'); for (const u of ['/api/documents', '/api/questions?doc=x', '/api/teach', '/api/cases', `/api/documents/${w.id}/file`]) assert.equal((await w.call('GET', u)).status, 403, u); await set(null, 'learn', null); assert.equal(w.db.one('SELECT count(*) n FROM questions')!.n, n);
  await set(null, 'upload', 'off'); assert.equal((await w.call('POST', '/api/documents/text', { title: 'x', text: 'y' })).status, 403); assert.equal((await w.call('POST', '/api/documents?mode=cloud', {})).status, 403); assert.equal((await w.call('GET', '/api/documents')).status, 200);
  await set(null, 'edit', 'off'); const q = w.db.one('SELECT id FROM questions')!.id; assert.equal((await w.call('PATCH', `/api/questions/${q}`, { bookmarked: true })).status, 200); assert.equal((await w.call('PATCH', `/api/questions/${q}`, { active: false })).status, 403); assert.equal((await w.call('POST', `/api/questions/${q}/replace`, {})).status, 403);
  await set(null, 'puzzles', 'off'); assert.equal((await w.call('POST', '/api/drills', { kind: 'maths', score: 5, detail: {} })).status, 403); assert.equal((await w.call('POST', '/api/drills', { kind: 'breath', score: 5, detail: {} })).status, 200);
  await set(null, 'export', 'off'); assert.equal((await w.call('GET', '/api/me/export')).status, 403); await w.close();
});
test('admin: with cloud AI off nothing is sent out, whatever a book was set to', async () => {
  const w = await ready(), c = await control(w, false); await c.admin('PUT', '/api/admin/policy', { who: null, key: 'cloud', value: 'off' }); const before = w.ai.calls.length, q = w.db.one("SELECT id FROM questions WHERE level=3 AND origin='ai'")!.id;
  const r = await w.call('POST', `/api/questions/${q}/answer`, { mode: 'written', answer: 'You run it on machines that you own and manage it from the cloud.', felt: 3, hints: 0 }); assert.equal(r.status, 200); assert.equal(r.body.marking.by, 'builtin'); await w.call('POST', `/api/documents/${w.id}/process`, { from: 6, to: 6 }); await w.drain(); assert.equal(w.ai.calls.length, before); assert.equal((await w.call('GET', '/api/overview')).body.ai, false); await w.close();
});
test('admin: a part that is off does not ring', async () => {
  const w = await world(), c = await control(w), said: string[] = [], r = new Reminders(w.db, () => Date.now(), (t) => said.push(t)); let on = false; r.allowed = (_p, f) => f !== 'todo' || on; await w.call('POST', '/api/tasks', { title: 'Quiet', remindAt: new Date(Date.now() - 1000).toISOString() });
  r.tick(); assert.deepEqual(said, []); on = true; r.tick(); assert.deepEqual(said, ['Quiet']); void c; await w.close();
});
test('admin: every change is in the history and can be taken back, unless something newer replaced it', async () => {
  const w = await world(), c = await control(w), set = (value: string | null, reason = '') => c.admin('PUT', '/api/admin/policy', { who: null, key: 'teach', value, reason }); await set('off', 'Exam week'); let h = (await c.admin('GET', '/api/admin/history')).body; assert.deepEqual([h[0].actor, h[0].action, h[0].target, h[0].before, h[0].after, h[0].reason, h[0].can], ['Narashiman', 'Teach it back', 'Everybody', null, 'off', 'Exam week', true]);
  const first = h[0].id; await set('on'); assert.equal((await c.admin('POST', `/api/admin/history/${first}/undo`, {})).status, 409); await set('off'); h = (await c.admin('GET', '/api/admin/history')).body; assert.equal((await c.admin('POST', `/api/admin/history/${h[0].id}/undo`, {})).status, 200); assert.equal((await w.call('GET', '/api/teach')).status, 200); h = (await c.admin('GET', '/api/admin/history')).body; assert.equal(h[0].reason, 'Taken back'); assert.equal((await set('sideways')).status, 400); assert.equal((await c.admin('PUT', '/api/admin/policy', { who: null, key: 'nothing', value: 'on' })).status, 400);
  assert.ok(!(await w.call('GET', '/api/me/export')).body.audit); await w.close();
});
test('admin: roles. A viewer looks, a manager changes switches, only an owner handles administrators, and one owner always stays', async () => {
  const w = await world(), c = await control(w); await c.admin('POST', '/api/admin/admins', { name: 'Vee', password: PW, role: 'viewer' }); await c.admin('POST', '/api/admin/admins', { name: 'Manu', password: PW, role: 'manager' }); const into = async (name: string) => c.as((await w.call('POST', '/api/admin/login', { name, password: PW })).body.token), vee = await into('Vee'), manu = await into('Manu');
  assert.equal((await vee('GET', '/api/admin')).status, 200); assert.equal((await vee('PUT', '/api/admin/policy', { who: null, key: 'teach', value: 'off' })).status, 403); assert.equal((await manu('PUT', '/api/admin/policy', { who: null, key: 'teach', value: 'off' })).status, 200); for (const x of [vee, manu]) { assert.equal((await x('POST', '/api/admin/admins', { name: 'Z', password: PW, role: 'owner' })).status, 403); assert.equal((await x('POST', '/api/admin/remove', { password: PW })).status, 403); }
  const list = (await c.admin('GET', '/api/admin')).body.admins, id = (n: string) => list.find((a: any) => a.name === n).id; assert.equal((await c.admin('DELETE', `/api/admin/admins/${id('Narashiman')}`)).status, 400, 'the last owner'); assert.equal((await c.admin('DELETE', `/api/admin/admins/${id('Vee')}`)).status, 200); assert.equal((await vee('GET', '/api/admin')).status, 401, 'a removed administrator is out at once'); await w.close();
});
test('admin: signing up can be closed, people can be added with an audience, and their learning is never shown', async () => {
  const w = await ready(), c = await control(w, false); await c.admin('PUT', '/api/admin/policy', { who: null, key: 'join', value: 'off' }); assert.equal((await w.call('POST', '/api/profiles', { name: 'Ravi', password: 'long enough' })).status, 403); const r = await c.admin('POST', '/api/admin/people', { name: 'Ravi', password: 'long enough', audience: 'mind' }); assert.equal(r.status, 200);
  const all = (await c.admin('GET', '/api/admin')).body, ravi = all.people.find((p: any) => p.name === 'Ravi'); assert.equal(ravi.audience, 'mind'); assert.equal(ravi.on.learn, false); assert.ok(!/statement|answer"|attempts|book\.pdf/.test(JSON.stringify(all)));
  await w.call('POST', '/api/login', { name: 'Ravi', password: 'long enough' }); assert.equal((await w.call('GET', '/api/documents')).status, 403); assert.equal((await w.call('GET', '/api/brain')).status, 200); assert.equal((await w.call('GET', '/api/session')).body.audience, 'mind');
  await w.call('POST', '/api/me/delete', { confirm: 'Ravi' }); assert.equal(w.db.one('SELECT count(*) n FROM policy_person')!.n, 0); assert.equal((await c.admin('POST', '/api/admin/remove', { password: 'wrong' })).status, 401); assert.equal((await c.admin('POST', '/api/admin/remove', { password: PW })).status, 200); assert.equal((await w.call('GET', '/api/session')).body.admin, false); assert.equal((await w.call('POST', '/api/profiles', { name: 'Open again', password: 'long enough' })).status, 200); assert.ok(w.db.one("SELECT 1 x FROM audit WHERE action='Admin control removed'")); await w.close();
});
