import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AiError } from '../server/ai/llm.ts';
import { checkCaseQuestion } from '../server/learn/cases.ts';
import { markChoices } from '../server/learn/mark.ts';
import { ready } from './helpers.ts';

const SOURCE = 'Backups that are kept in another building survive a fire. A backup that was never restored in a test cannot be trusted.', SCENE = 'Priya looks after the records of a clinic with 40 beds. The only copy is on a disk in the same room. The owner asks what to do first.';
const good = { concept: 'C1', kind: 'one' as const, question: 'What should Priya change first?', answer: 'Keep a backup in another building, because a fire would destroy both copies in one room.', points: ['A backup in another building survives a fire'], hint: 'Think about what one accident could reach.', options: [['Keep a copy in another building', true], ['Buy a faster disk for the room', false], ['Print the records each evening', false], ['Make a second copy on the same disk', false]].map(([text, correct]) => ({ text: text as string, correct: correct as boolean, why: 'Because of the fire.' })) };
const q = (x: any) => checkCaseQuestion({ ...good, ...x }, SOURCE, SCENE, []);

test('scenarios: a question must be fair, original and answered by the book', () => {
  const ok = q({}); assert.ok(typeof ok !== 'string'); assert.equal(ok.level, 8); assert.equal(ok.hints.length, 1);
  assert.match(q({ points: ['Backups should be made every 15 minutes'] }) as string, /figure/); assert.ok(typeof q({ points: ['For 40 beds, a backup in another building survives a fire'] }) !== 'string', 'a figure from the situation is fine');
  assert.match(q({ points: ['Hire three more nurses quickly'], answer: 'Hire more nurses.' }) as string, /does not come from the material/); assert.match(q({ question: 'According to the text, what comes first?' }) as string, /cannot see/);
  assert.match(q({ options: good.options.slice(0, 3) }) as string, /four choices/); assert.match(q({ options: good.options.map((o) => ({ ...o, correct: true })) }) as string, /four choices/); assert.match(q({ kind: 'many' }) as string, /five choices/); assert.match(q({ options: good.options.map((o, i) => ({ ...o, text: i ? o.text : 'All of the above' })) }) as string, /not fair/);
  assert.match(q({ options: good.options.map((o) => (o.correct ? { ...o, text: `${o.text}, because a fire, a flood or a thief in this one room would otherwise take every copy that the clinic has at once` } : o)) }) as string, /much longer/);
  { let n = 0; const silly = (k: number) => q({ options: good.options.map((o) => (!o.correct && n++ < k ? { ...o, text: `Never ${o.text}` } : o)) }) as any; assert.equal(silly(1).options.length, 3, 'a foolish choice goes'); n = 0; assert.match(silly(2), /obviously wrong/); }
  assert.match(checkCaseQuestion(good, SOURCE, SCENE, ['What should Priya change first?']) as string, /twice/); assert.equal((q({ hint: 'Keep a backup in another building, a fire would destroy copies.' }) as any).hints.length, 0, 'a hint that is the answer goes');
});
test('scenarios: with several right choices, all must be found and nothing wrong added', () => {
  const o = [true, true, false, false, false].map((correct, i) => ({ text: `T${i}`, correct, why: `w${i}` })), m = (...p: number[]) => markChoices(o, p); assert.deepEqual([m(0, 1).score, m(0, 1).category], [100, 'full']); assert.deepEqual([m(0).score, m(0).category], [50, 'partial']); assert.deepEqual([m(0, 2).score, m(0, 2).category], [0, 'wrong'], 'guessing does not pay'); assert.equal(m(3, 4).score, 0); assert.match(m(0, 2).notice!, /T0; T1/);
});
test('scenarios: written from the book, answered, kept and brought back', async () => {
  const w = await ready(), made = await w.call('POST', '/api/cases', { doc: w.id, style: 'exam', count: 3 }); assert.equal(made.status, 200, JSON.stringify(made.body)); const c = (await w.call('GET', `/api/cases/${made.body.id}`)).body; assert.equal(c.ask.length, 3); assert.match(c.situation, /Meera/); assert.deepEqual(c.ask.map((x: any) => x.choose), [1, 2, 1]);
  assert.ok(!/"correct"|"why"|which fits here/.test(JSON.stringify(c)), 'the page never receives the answers'); const right = (id: string) => JSON.parse(w.db.one('SELECT options FROM questions WHERE id=?', id)!.options).flatMap((o: any, i: number) => (o.correct ? [i] : []));
  const a = await w.call('POST', `/api/questions/${c.ask[0].id}/answer`, { mode: 'mcq', answer: '', choice: right(c.ask[0].id)[0], felt: 3, hints: 0 }); assert.equal(a.body.marking.score, 100); assert.equal((await w.call('POST', `/api/questions/${c.ask[1].id}/answer`, { mode: 'mcq', answer: '', choices: [0], felt: 3, hints: 0 })).status, 400, 'choose two means two'); const two = await w.call('POST', `/api/questions/${c.ask[1].id}/answer`, { mode: 'mcq', answer: '', choices: right(c.ask[1].id), felt: 3, hints: 0 }); assert.equal(two.body.marking.score, 100); assert.ok(two.body.mastery.depth <= 1, 'choosing proves recognition at most');
  let list = (await w.call('GET', '/api/cases')).body.cases; assert.deepEqual([list[0].answered, list[0].score], [2, null]); await w.call('POST', `/api/questions/${c.ask[2].id}/answer`, { mode: 'mcq', answer: '', choice: 3, felt: 1, hints: 0 }); list = (await w.call('GET', '/api/cases')).body.cases; assert.equal(list[0].score, 67);
  // It never turns up without its situation in ordinary study, in the counts or in saved questions.
  const ids = new Set(c.ask.map((x: any) => x.id)), seen: string[] = []; for (let i = 0; i < 80; i++) { const n = (await w.call('POST', '/api/study/next', { difficulty: 'examination', scope: 'again', exclude: seen })).body.question; if (!n) break; assert.ok(!ids.has(n.id)); seen.push(n.id); } assert.ok(seen.length > 5);
  w.lib.flush(); const d = w.db.one('SELECT * FROM documents')!, dir = w.lib.dirOf(d); assert.match(readFileSync(path.join(dir, 'Questions and answers.md'), 'utf8'), /# Scenarios[\s\S]*Meera/); assert.equal((await w.call('DELETE', `/api/documents/${w.id}`)).status, 200); assert.ok(existsSync(path.join(dir, 'qna.json')) && !w.db.one('SELECT 1 x FROM cases'));
  const calls = w.ai.calls.length, back = (await w.call('GET', '/api/saved')).body; await w.call('POST', '/api/saved/open', { folder: (back.saved ?? back)[0].key ?? (back.saved ?? back)[0].folder }); list = (await w.call('GET', '/api/cases')).body.cases; assert.deepEqual([list.length, list[0].questions, list[0].score], [1, 3, 67]); assert.equal(w.ai.calls.length, calls, 'no AI was needed'); await w.close();
});
test('scenarios: the examiner is told the situation, and an interview is answered in own words', async () => {
  const w = await ready(), id = (await w.call('POST', '/api/cases', { doc: w.id, style: 'interview', count: 2 })).body.id, c = (await w.call('GET', `/api/cases/${id}`)).body; assert.ok(c.ask.every((x: any) => !x.choices && x.choose === 0)); await w.call('POST', `/api/questions/${c.ask[0].id}/answer`, { mode: 'written', answer: 'I would keep the tills running in each shop, because the connection fails most weeks.', felt: 3, hints: 0 });
  const said = w.ai.calls.at(-1)!; assert.equal(said.name, 'marking'); assert.match(said.user, /Situation: You are the new systems manager\. Meera runs/); assert.match(said.user, /Six shops, two people/); assert.equal((await w.call('POST', `/api/questions/${c.ask[0].id}/replace`, {})).status, 400);
  assert.equal((await w.call('DELETE', `/api/cases/${id}`)).status, 200); assert.equal((await w.call('GET', `/api/cases/${id}`)).status, 404); assert.equal(w.db.one('SELECT count(*) n FROM attempts')!.n, 1, 'the answer stays in the history'); await w.close();
});
test('scenarios: a weak draft is asked for again, and nothing half good is kept', async () => {
  const w = await ready(), fine = w.ai.case.bind(w.ai); let n = 0; w.ai.over.case = (u) => { const r = fine(u); if (!n++) r.questions.forEach((x: any) => { x.points = ['Buy 5000 umbrellas for the monsoon']; }); return r; };
  assert.equal((await w.call('POST', '/api/cases', { doc: w.id, style: 'work', count: 2 })).status, 200); assert.equal(n, 2); assert.match(w.ai.calls.filter((c) => c.name === 'case').at(-1)!.user, /The last attempt was refused: the answer uses a figure nobody was given/);
  w.ai.over.case = (u) => ({ ...fine(u), situation: 'Too short to be a real situation, but long enough for the shape that is asked for here.' }); const bad = await w.call('POST', '/api/cases', { doc: w.id, style: 'work', count: 2 }); assert.equal(bad.status, 400); assert.match(bad.body.error, /nothing was kept/); assert.equal(w.db.one('SELECT count(*) n FROM cases')!.n, 1); await w.close();
});
test('scenarios: without an AI the app says so, a limit is told honestly, and other people see nothing', async () => {
  const none = await ready({ key: false }); const r = await none.call('POST', '/api/cases', { doc: none.id, style: 'exam', count: 3 }); assert.equal(r.status, 400); assert.match(r.body.error, /needs an AI/); await none.close();
  const w = await ready(); const id = (await w.call('POST', '/api/cases', { doc: w.id, style: 'exam', count: 2 })).body.id; w.ai.fail = () => new AiError('quota', 'used up', 0); assert.equal((await w.call('POST', '/api/cases', { doc: w.id, style: 'exam', count: 2 })).status, 503); w.ai.fail = null;
  w.setCookie(''); await w.call('POST', '/api/profiles', { name: 'Ravi', password: 'long enough' }); assert.equal((await w.call('GET', `/api/cases/${id}`)).status, 404); assert.equal((await w.call('DELETE', `/api/cases/${id}`)).status, 404); assert.equal((await w.call('POST', '/api/cases', { doc: w.id, style: 'exam', count: 2 })).status, 404); assert.equal((await w.call('GET', '/api/cases')).body.cases.length, 0); await w.close();
});
test('scenarios: a slow private AI does not run into the time limit of the browser', async () => {
  const w = await ready(), ask = w.router.ask.bind(w.router); let free = () => {}; const gate = () => new Promise<void>((ok) => { free = ok; }); let hold = gate(); (w.router as any).ask = async (...a: any[]) => { if (a[2] === 'case') await hold; return (ask as any)(...a); }; process.env.SQ_CASE_WAIT = '30';
  try {
    const b = { doc: w.id, style: 'exam', count: 2 }; assert.deepEqual((await w.call('POST', '/api/cases', b)).body, { writing: true }); assert.equal((await w.call('GET', '/api/cases')).body.writing, true); assert.match((await w.call('POST', '/api/cases', b)).body.error, /already being written/); assert.deepEqual((await w.call('GET', '/api/cases/writing')).body, { writing: true });
    free(); let r: any; do r = (await w.call('GET', '/api/cases/writing')).body; while (r.writing); assert.ok(r.id); const home = (await w.call('GET', '/api/cases')).body; assert.deepEqual([home.writing, home.cases[0].id], [false, r.id]); assert.deepEqual((await w.call('GET', '/api/cases/writing')).body, { id: null });
    // A failure is told once, and then another try is possible.
    hold = gate(); w.ai.fail = () => new AiError('quota', 'used up', 0); assert.equal((await w.call('POST', '/api/cases', b)).body.writing, true); free(); let e: any; do e = await w.call('GET', '/api/cases/writing'); while (e.body.writing); assert.ok(e.status >= 400, JSON.stringify(e.body)); assert.deepEqual((await w.call('GET', '/api/cases/writing')).body, { id: null });
  } finally { delete process.env.SQ_CASE_WAIT; } await w.close();
});
