import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AUDIENCES, FEATURES, resolve } from '../shared/features.ts';
import { Library } from '../server/library.ts';
import { ready, world } from './helpers.ts';

const later = async (f: () => boolean, ms = 6000) => { for (let i = 0; i < ms / 50 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(f(), 'it took too long'); };
const PERSONAL = FEATURES.filter((f) => !f.all), below = (id: string): string[] => FEATURES.filter((f) => f.needs?.includes(id)).flatMap((f) => [f.id, ...below(f.id)]);

test('own parts: every single part can be hidden by itself, and shown again', () => {
  const all = resolve({}, {}, [], {}); assert.ok(FEATURES.every((f) => all.on[f.id] && all.may[f.id])); assert.equal(all.own, false, 'everything is shown until somebody decides');
  for (const f of PERSONAL) {
    const x = resolve({}, {}, [], { [f.id]: 'off' }), gone = FEATURES.filter((y) => !x.on[y.id]).map((y) => y.id); assert.deepEqual(gone.sort(), [f.id, ...new Set(below(f.id))].sort(), `${f.id} hides itself and only what cannot work without it`);
    assert.ok(FEATURES.every((y) => x.may[y.id]), 'it is hidden, not forbidden'); assert.equal(x.own, true); assert.equal(resolve({}, {}, [], { [f.id]: 'on' }).own, false);
  }
});
test('own parts: a ready-made set can be changed part by part', () => {
  for (const a of AUDIENCES) for (const f of PERSONAL) { const with1 = resolve({}, {}, [a.id], { [f.id]: 'on' }), without = resolve({}, {}, [a.id], { [f.id]: 'off' }); assert.equal(without.on[f.id], false, `${a.id} without ${f.id}`); if ((f.needs ?? []).every((n) => with1.on[n])) assert.equal(with1.on[f.id], true, `${a.id} with ${f.id}`); }
});
test('own parts: nobody can switch on what an administrator has switched off, and hiding always works', () => {
  assert.equal(resolve({ cloud: 'off' }, {}, [], { cloud: 'on' }).on.cloud, false); assert.equal(resolve({ audience: 'company' }, {}, [], { brain: 'on' }).on.brain, false); assert.equal(resolve({}, { focus: 'off' }, [], { focus: 'on' }).on.focus, false);
  const x = resolve({ audience: 'company' }, { habits: 'on' }, ['mind'], { habits: 'off', cases: 'off' }); assert.deepEqual([x.on.habits, x.may.habits, x.on.cases, x.may.cases, x.on.exams], [false, true, false, true, true]);
});
test('own parts: kept for this person only, refused by the server with the right words, and nonsense is not accepted', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); assert.equal((await w.call('GET', '/api/habits')).status, 200);
  assert.equal((await w.call('PUT', '/api/settings', { parts: { habits: 'off', revise: 'off' } })).status, 200); const s = (await w.call('GET', '/api/session')).body; assert.deepEqual([s.features.habits, s.may.habits, s.features.revise, s.features.library], [false, true, false, true]);
  const no = await w.call('GET', '/api/habits'); assert.equal(no.status, 403); assert.match(no.body.error, /You have hidden “Habits”/); assert.equal((await w.call('GET', '/api/documents')).status, 200);
  for (const bad of [{ nothing: 'off' }, { habits: 'maybe' }, ['habits']]) assert.equal((await w.call('PUT', '/api/settings', { parts: bad })).status, 400);
  w.setCookie(''); await w.call('POST', '/api/profiles', { name: 'Ravi', password: 'long enough' }); assert.equal((await w.call('GET', '/api/habits')).status, 200, 'another person sees everything'); await w.close();
});
test('affirmations: the list, the named lists and the sentence are kept', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); const x = { affirmations: ['I am calm.'], wish: 'I read one page at a time.', affirmationLists: [{ name: 'Morning', lines: ['I begin well.', 'I am awake.'] }] };
  assert.equal((await w.call('PUT', '/api/settings', x)).status, 200); const s = (await w.call('GET', '/api/settings')).body; for (const [k, v] of Object.entries(x)) assert.deepEqual(s[k], v); assert.equal((await w.call('PUT', '/api/settings', { affirmationLists: [{ name: '', lines: ['x'] }] })).status, 400); await w.close();
});
test('deleting a book: a folder that OneDrive holds is no error, does not come back, and goes a little later', async () => {
  const w = await ready({ key: false, mode: 'builtin' }), d = w.db.one('SELECT * FROM documents WHERE id=?', w.id)!, dir = w.lib.dirOf(d), real = w.lib.wipe; assert.ok(existsSync(dir)); let held = true;
  w.lib.wipe = (x) => { if (held) throw Object.assign(new Error('EPERM, Permission denied'), { code: 'EPERM' }); real(x); };
  const r = await w.call('DELETE', `/api/documents/${w.id}?erase=1`); assert.deepEqual([r.status, r.body], [200, { ok: true, later: true }]); assert.deepEqual((await w.call('GET', '/api/documents')).body, []); assert.deepEqual((await w.call('GET', '/api/saved')).body, [], 'not offered as a saved book'); assert.ok(existsSync(dir));
  held = false; await later(() => !existsSync(dir)); assert.equal(w.lib.waiting, 0); await w.close();
});
test('deleting a book: the work is taken up again after a start, and never touches a folder that is in use or has something new', async () => {
  const w = await world(), dir = (n: string) => path.join(w.lib.root, n), real = w.lib.wipe; for (const n of ['Old', 'New']) { mkdirSync(dir(n), { recursive: true }); writeFileSync(path.join(dir(n), 'a.txt'), 'x'); } w.lib.wipe = () => { throw new Error('EPERM'); }; assert.equal(w.lib.erase('Old'), false); assert.equal(w.lib.erase('New'), false); w.lib.stop();
  const list = path.join(w.dir, 'files', 'still-to-remove.json'), kept = JSON.parse(readFileSync(list, 'utf8')); assert.equal(Object.keys(kept).length, 2); for (const k of Object.keys(kept)) kept[k] = Date.now() - 60_000; writeFileSync(list, JSON.stringify(kept)); const { utimesSync } = await import('node:fs'); utimesSync(path.join(dir('Old'), 'a.txt'), new Date(Date.now() - 90_000), new Date(Date.now() - 90_000));
  const again = new Library(w.db, w.lib.root, path.join(w.dir, 'files')); again.wipe = real; again.start(); await later(() => !existsSync(dir('Old')) && again.waiting === 0); assert.ok(existsSync(path.join(dir('New'), 'a.txt')), 'a file that came later is safe'); assert.ok(!existsSync(list)); again.stop(); assert.equal(w.lib.erase('..'), true); assert.ok(existsSync(w.lib.root)); await w.close();
});
