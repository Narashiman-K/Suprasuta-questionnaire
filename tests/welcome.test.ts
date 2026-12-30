import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AUDIENCES, PURPOSES, resolve } from '../shared/features.ts';
import { SAMPLE_CASE, SAMPLE_LESSON } from '../shared/sample.ts';
import { checkCaseQuestion } from '../server/learn/cases.ts';
import { world } from './helpers.ts';

test('purposes: several are joined, an administrator comes first, and own data is never hidden', () => {
  assert.deepEqual(PURPOSES.map((p) => p.id).sort(), AUDIENCES.map((a) => a.id).filter((a) => a !== 'everything').sort());
  const both = resolve({}, {}, ['certificate', 'mind']); assert.deepEqual([both.own, both.on.cases, both.on.brain, both.on.puzzles, both.on.sharing], [true, true, true, true, false]);
  for (const p of PURPOSES) { const x = resolve({}, {}, [p.id]); for (const f of ['export', 'files', 'join', 'cloud', 'keys', 'keyshare']) assert.equal(x.on[f], true, `${p.id} ${f}`); }
  assert.equal(resolve({ audience: 'company' }, {}, ['mind']).on.brain, false); assert.equal(resolve({ audience: 'company' }, {}, ['mind']).own, false); assert.equal(resolve({}, { audience: 'mind' }, ['certificate']).on.learn, false); assert.equal(resolve({ teach: 'off' }, {}, ['certificate']).on.teach, false, 'a switch still holds');
  assert.ok(Object.values(resolve({}, {}, []).on).every(Boolean)); assert.ok(Object.values(resolve({}, {}, ['nonsense', 'everything']).on).every(Boolean));
});
test('first start: a new person is asked once, and the choice can be changed', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); const s = async () => (await w.call('GET', '/api/session')).body; let x = await s(); assert.deepEqual([x.welcome, x.chosen, x.own], [true, true, false]);
  assert.equal((await w.call('PUT', '/api/settings', { purposes: ['certificate'] })).status, 200); x = await s(); assert.deepEqual([x.welcome, x.own, x.features.habits, x.features.cases], [false, true, false, true]);
  const no = await w.call('GET', '/api/habits'); assert.equal(no.status, 403); assert.match(no.body.error, /not among the parts you chose/); assert.equal((await w.call('PUT', '/api/settings', { purposes: ['spy'] })).status, 400);
  await w.call('PUT', '/api/settings', { purposes: [] }); x = await s(); assert.deepEqual([x.welcome, x.own, x.features.habits], [false, false, true]);
  await w.call('POST', '/api/admin/setup', { name: 'Boss', password: 'admin password 1', mine: 'long enough' }); w.db.run("INSERT INTO policy VALUES('audience','company','','')".replace(",'','')", w.db.all('PRAGMA table_info(policy)').slice(2).map(() => ",''").join('') + ')')); assert.equal((await s()).chosen, false, 'an administrator has chosen'); await w.close();
});
test('first start: somebody who already has something here is not asked', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); await w.call('POST', '/api/tasks', { title: 'Buy tea' }); assert.equal((await w.call('GET', '/api/session')).body.welcome, false); await w.close();
});
test('sample lesson: added once, works without AI, is kept in its folder, and its scenario too', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); const { id } = (await w.call('POST', '/api/documents/sample', {})).body; assert.ok(id); assert.equal((await w.call('POST', '/api/documents/sample', {})).body.id, id, 'only once');
  const doc = (await w.call('GET', `/api/documents/${id}`)).body; assert.deepEqual([doc.status, doc.concepts.length, doc.jobs.length], ['ready', SAMPLE_LESSON.ideas.length, 0]); let n = 0; const seen: string[] = [];
  for (; n < 4; n++) { const q = (await w.call('POST', '/api/study/next', { doc: id, difficulty: 'adaptive', scope: 'new', exclude: seen })).body.question; assert.ok(q, `question ${n}`); seen.push(q.id); const row = w.db.one('SELECT * FROM questions WHERE id=?', q.id)!, o = row.options && JSON.parse(row.options), right = o?.findIndex((y: any) => y.correct); const r = await w.call('POST', `/api/questions/${q.id}/answer`, o ? { mode: 'mcq', answer: '', choice: right, felt: 3, hints: 0 } : { mode: 'written', answer: row.reference, felt: 3, hints: 0 }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.marking.score >= 60, JSON.stringify(r.body.marking)); }
  assert.equal(w.ai.calls.length, 0, 'no AI was used'); const c = (await w.call('GET', '/api/cases')).body.cases; assert.equal(c.length, 1); assert.equal((await w.call('GET', `/api/cases/${c[0].id}`)).body.ask[1].choose, 2);
  w.lib.flush(); const dir = w.lib.dirOf(w.db.one('SELECT * FROM documents')!); assert.ok(existsSync(path.join(dir, `${SAMPLE_LESSON.title}.md`))); assert.match(readFileSync(path.join(dir, 'Questions and answers.md'), 'utf8'), /Meera/); await w.close();
});
test('sample lesson: its questions are fair, by the same rules as those of the AI', () => {
  const all = SAMPLE_LESSON.ideas.map((i) => i.text).join(' '), said: string[] = [];
  for (const q of [...SAMPLE_LESSON.ideas.flatMap((i) => i.ask), ...SAMPLE_CASE.ask]) { assert.ok(!said.includes(q.prompt)); said.push(q.prompt); if (!q.right) continue; const len = (l: [string, string][]) => l.reduce((s, x) => s + x[0].length, 0) / l.length; assert.ok(len(q.right) <= 1.5 * len(q.wrong!), `the right answer of "${q.prompt}" is too long`); assert.equal(q.right.length + q.wrong!.length, q.right.length > 1 ? 5 : 4); assert.equal(new Set([...q.right, ...q.wrong!].map((x) => x[0])).size, q.right.length + q.wrong!.length); }
  for (const q of SAMPLE_CASE.ask) { const r = checkCaseQuestion({ concept: 'C1', kind: q.right!.length > 1 ? 'many' : 'one', question: q.prompt, answer: q.reference, points: q.points, hint: q.hint, options: [...q.right!.map(([text, why]) => ({ text, why, correct: true })), ...q.wrong!.map(([text, why]) => ({ text, why, correct: false }))] }, all, SAMPLE_CASE.situation, []); assert.equal(typeof r, 'object', `${q.prompt}: ${r}`); }
});
