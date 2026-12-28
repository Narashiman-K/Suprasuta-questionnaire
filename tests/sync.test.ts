import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Db, newId, now, SCHEMA } from '../server/db.ts';
import { SHARED, Sync } from '../server/sync.ts';
import { diskMemory, FolderStore } from '../server/sync-folder.ts';

const temp = (n: string) => mkdtempSync(path.join(os.tmpdir(), `sq-${n}-`)), folder = () => { const f = temp('shared'); mkdirSync(path.join(f, 'data')); return f; };
/** One device: its own working copy, connected to a shared folder. */
function device(shared: string, dir = temp('dev')) { const db = new Db(path.join(dir, 'w.db')), s = new Sync(db, new FolderStore(shared), diskMemory(path.join(dir, 'sync')), (f) => new Db(f).close()); return { db, s, dir, names: () => db.all('SELECT name FROM profiles ORDER BY name').map((r) => r.name) }; }
const person = (d: Db, name = 'Asha', id = newId()) => { d.insert('profiles', { id, name, pass_hash: 'x', created_at: now() }); return id; }, task = (d: Db, p: string, title: string, id = newId()) => { d.insert('tasks', { id, profile_id: p, title, at: now() }); return id; }, titles = (d: Db) => d.all('SELECT title FROM tasks ORDER BY title').map((r) => r.title);

test('a second device opens the folder and finds everything, with no new profile', async () => {
  const f = folder(), a = device(f), p = person(a.db); task(a.db, p, 'Read'); await a.s.now(); assert.equal(a.s.state.problem, null);
  const b = device(f); await b.s.now(); assert.deepEqual(b.names(), ['Asha']); assert.deepEqual(titles(b.db), ['Read']); assert.equal(b.db.one('SELECT pass_hash h FROM profiles')!.h, 'x');
});
test('changes made on both sides meet, in any order, and settle', async () => {
  const f = folder(), a = device(f), p = person(a.db), t1 = task(a.db, p, 'One'), t2 = task(a.db, p, 'Two'), t3 = task(a.db, p, 'Three'); await a.s.now(); const b = device(f); await b.s.now();
  a.db.run("UPDATE tasks SET title='One, changed at home' WHERE id=?", t1); a.db.run('DELETE FROM tasks WHERE id=?', t2); task(a.db, p, 'New at home'); a.db.run('UPDATE tasks SET important=1 WHERE id=?', t3);
  b.db.run("UPDATE tasks SET note='added on the phone' WHERE id=?", t3); task(b.db, p, 'New on the phone');
  await a.s.now(); await b.s.now(); await a.s.now(); await b.s.now(); const want = ['New at home', 'New on the phone', 'One, changed at home', 'Three'];
  assert.deepEqual(titles(a.db), want); assert.deepEqual(titles(b.db), want); for (const x of [a, b]) { const r = x.db.one('SELECT * FROM tasks WHERE id=?', t3)!; assert.equal(r.important, 1); assert.equal(r.note, 'added on the phone'); }
  const s = await new FolderStore(f).stamp(SHARED); await a.s.now(); await b.s.now(); assert.equal(await new FolderStore(f).stamp(SHARED), s, 'nothing is written when nothing changed');
});
test('deleted on one device but changed on the other: kept, never lost', async () => {
  const f = folder(), a = device(f), p = person(a.db), t = task(a.db, p, 'Keep me'); await a.s.now(); const b = device(f); await b.s.now(); a.db.run('DELETE FROM tasks WHERE id=?', t); b.db.run("UPDATE tasks SET title='Keep me, edited' WHERE id=?", t); await a.s.now(); await b.s.now(); await a.s.now(); assert.deepEqual(titles(a.db), ['Keep me, edited']);
});
test('deleting a person removes what was theirs everywhere, with nothing left hanging', async () => {
  const f = folder(), a = device(f), p = person(a.db), r = person(a.db, 'Ravi'); task(a.db, p, 'Hers'); task(a.db, r, 'His'); await a.s.now(); const b = device(f); await b.s.now(); a.db.run('DELETE FROM profiles WHERE id=?', p); task(b.db, p, 'Late'); await a.s.now(); await b.s.now(); assert.deepEqual(b.names(), ['Ravi']); assert.deepEqual(titles(b.db), ['His']); assert.equal(b.db.all('PRAGMA foreign_key_check').length, 0);
});
test('AI keys, sign-ins and work in progress stay on the device', async () => {
  const f = folder(), a = device(f), p = person(a.db); a.db.insert('logins', { token_hash: 'SIGNEDINHERE', profile_id: p, expires_at: 9e15 }); a.db.insert('api_keys', { id: 'k', profile_id: p, provider: 'groq', label: '', blob: 'SECRETBLOB', last4: '1234', model: 'm', created_at: now() }); await a.s.now();
  const raw = readFileSync(path.join(f, 'data', 'questionnaire.db')); assert.ok(!raw.includes('SECRETBLOB')); assert.ok(!raw.includes('SIGNEDINHERE')); const b = device(f); await b.s.now(); assert.equal(b.db.all('SELECT * FROM api_keys').length, 0); task(b.db, p, 'x'); await b.s.now(); await a.s.now(); assert.equal(a.db.all('SELECT * FROM api_keys').length, 1); assert.equal(a.db.all('SELECT * FROM logins').length, 1); assert.deepEqual(titles(a.db), ['x']);
});
test('the same person started on two devices before connecting: one profile, all the work', async () => {
  const f = folder(), a = device(f), b = device(f), pa = person(a.db, 'Asha'), pb = person(b.db, 'asha'); task(a.db, pa, 'From the laptop'); task(b.db, pb, 'From the phone'); await a.s.now(); await b.s.now(); await a.s.now(); for (const x of [a, b]) { assert.equal(x.names().length, 1); assert.deepEqual(titles(x.db), ['From the laptop', 'From the phone']); }
});
test('a second copy made by the drive is brought in and put away', async () => {
  const f = folder(), a = device(f), p = person(a.db); await a.s.now(); const lone = temp('lone'), c = new Db(path.join(lone, 'c.db')); person(c, 'Asha', p); task(c, p, 'Only in the second copy'); c.raw.exec('PRAGMA wal_checkpoint(TRUNCATE)'); c.close(); writeFileSync(path.join(f, 'data', 'questionnaire-SURFACE.db'), readFileSync(path.join(lone, 'c.db'))); await a.s.now(); assert.deepEqual(titles(a.db), ['Only in the second copy']); assert.deepEqual(readdirSync(path.join(f, 'data')).filter((x) => x.endsWith('.db')), ['questionnaire.db']); assert.equal(readdirSync(path.join(f, 'data', 'backups')).length, 1); const b = device(f); await b.s.now(); assert.deepEqual(titles(b.db), ['Only in the second copy']);
});
test('a damaged file, a newer app and a missing folder never harm what is here', async () => {
  const f = folder(), a = device(f), p = person(a.db); task(a.db, p, 'Safe'); await a.s.now(); writeFileSync(path.join(f, 'data', 'questionnaire.db'), 'half a file'); await a.s.now(); assert.equal(a.s.state.problem, null); assert.deepEqual(titles(a.db), ['Safe']); const b = device(f); await b.s.now(); assert.deepEqual(titles(b.db), ['Safe']);
  const n = new DatabaseSync(path.join(f, 'data', 'questionnaire.db')); n.exec(`PRAGMA user_version=${SCHEMA + 1}`); n.close(); const before = readFileSync(path.join(f, 'data', 'questionnaire.db')); task(a.db, p, 'Later'); await a.s.now(); assert.match(a.s.state.problem!, /newer version/); assert.deepEqual(readFileSync(path.join(f, 'data', 'questionnaire.db')), before);
});
test('many random changes on three devices always end the same everywhere', async () => {
  const f = folder(), ds = [device(f), device(f), device(f)], p = person(ds[0].db); let seed = 5; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n; await ds[0].s.now(); await ds[1].s.now(); await ds[2].s.now();
  for (let i = 0; i < 260; i++) { const d = ds[rnd(3)], all = d.db.all('SELECT id FROM tasks'), x = all.length ? all[rnd(all.length)].id : null, k = rnd(10); if (k < 4 || !x) task(d.db, p, `t${i}`); else if (k < 7) d.db.run('UPDATE tasks SET title=?, important=? WHERE id=?', `t${i}`, rnd(2), x); else if (k < 8) d.db.run('DELETE FROM tasks WHERE id=?', x); else await d.s.now(); }
  for (let r = 0; r < 3; r++) for (const d of ds) await d.s.now(); const look = (d: Db) => JSON.stringify(d.all('SELECT * FROM tasks ORDER BY id')); assert.equal(look(ds[0].db), look(ds[1].db)); assert.equal(look(ds[1].db), look(ds[2].db)); assert.ok(ds[0].db.all('SELECT 1 FROM tasks').length > 20);
});

test('two devices save in the same instant and one overwrites the other: nothing is lost', async () => {
  const f = folder(), a = device(f), b = device(f), p = person(a.db); const old = task(a.db, p, 'Old'); await a.s.now(); await b.s.now(); class Blind extends FolderStore { override write(q: string, d: Uint8Array) { return super.write(q, d); } } // a drive that does not check
  task(a.db, p, 'From A'); task(b.db, p, 'From B'); b.db.run('DELETE FROM tasks WHERE id=?', old); const real = new Blind(f); let first = true; b.s.store = Object.assign(Object.create(real), { label: 'x', stamp: (q: string) => real.stamp(q), read: (q: string) => real.read(q), list: (q: string) => real.list(q), remove: (q: string) => real.remove(q), write: async (q: string, d: Uint8Array) => { if (first && q === SHARED) { first = false; await a.s.now(); } return real.write(q, d); } });
  await b.s.now(); for (let i = 0; i < 3; i++) { await a.s.now(); await b.s.now(); } assert.ok(titles(a.db).includes('From A') && titles(a.db).includes('From B')); assert.deepEqual(titles(a.db), titles(b.db));
});
test('two copies saved in the same millisecond with the same size are still told apart', async () => {
  const f = folder(), a = device(f), p = person(a.db); await a.s.now(); const s = new FolderStore(f), one = await s.stamp(SHARED); const { utimesSync, statSync } = await import('node:fs'), file = path.join(f, 'data', 'questionnaire.db'), t = statSync(file); task(a.db, p, 'x'); const b = a.s.snapshot(); writeFileSync(file, b); utimesSync(file, t.atime, t.mtime); assert.equal(statSync(file).size, t.size); assert.notEqual(await s.stamp(SHARED), one);
});
