import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AiError } from '../server/ai/llm.ts';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ready, world } from './helpers.ts';
const DAY = 86_400_000;
const study = (w: any, x: any = {}) => w.call('POST', '/api/study/next', { doc: w.id, difficulty: 'adaptive', scope: 'new', exclude: [], ...x });
const answer = (w: any, id: string, x: any = {}) => w.call('POST', `/api/questions/${id}/answer`, { mode: 'written', answer: 'It lets you run Azure services on machines that you own and keep nearby.', felt: 3, hints: 0, ...x });

test('main journey: import, map, study, answer, reveal, close, reopen', async () => {
  const w = await ready();
  let d = (await w.call('GET', `/api/documents/${w.id}`)).body;
  assert.equal(d.status, 'ready'); assert.equal(d.pages, 5); assert.equal(d.summary.coverage.pagesProcessed, 5);
  assert.equal(d.summary.coverage.passages, d.summary.coverage.passagesMapped); assert.ok(d.concepts.length >= 8); assert.ok(d.summary.coverage.notAssessable > 10);
  const q = (await study(w)).body.question; assert.ok(q);
  for (const k of ['reference', 'points', 'hintText']) assert.ok(!(k in q)); assert.ok(!JSON.stringify(q).includes('because 1'));
  const r = await answer(w, q.id, q.choices ? { mode: 'mcq', choice: 0, answer: '' } : {}); assert.equal(r.status, 200); assert.ok(r.body.reference); assert.ok(r.body.source.length);
  const q2 = (await study(w, { exclude: [q.id] })).body.question; assert.notEqual(q2.conceptId, q.conceptId);
  const rev = await answer(w, q2.id, { reveal: true, answer: '' }); assert.equal(rev.body.marking.score, null); assert.equal(rev.body.mastery.depth, 0);
  await w.close();
  const again = await world(w.dir, w.ai, w.master); again.setCookie(w.getCookie());
  d = (await again.call('GET', `/api/documents/${w.id}`)).body; assert.equal(d.summary.performance.answers, 2); assert.ok((await again.call('GET', '/api/overview')).body.upcoming.length + (await again.call('GET', '/api/overview')).body.due.length >= 1);
  await again.close();
});
test('coverage, performance and mastery stay separate; retention needs time', async () => {
  const w = await ready(); let now = Date.now(); w.study.clock = () => now;
  const c = (await w.call('GET', `/api/documents/${w.id}`)).body.concepts[0];
  const one = (await study(w, { scope: 'concept', concept: c.id, difficulty: 'intermediate' })).body; w.jobs.wantQuestions(w.id, [c.id], [2, 3, 4]); await w.drain();
  const qs = (await w.call('GET', `/api/questions?doc=${w.id}`)).body.filter((q: any) => q.concept_id === c.id); assert.ok(one); const l3 = qs.find((q: any) => q.level === 3);
  let r = await answer(w, l3.id); assert.equal(r.body.mastery.state, 'understood');
  let s = (await w.call('GET', `/api/documents/${w.id}`)).body.summary; assert.equal(s.performance.average, 100); assert.equal(s.coverage.attempted, 1); assert.equal(s.mastery.retained, 0);
  now += 8 * DAY; r = await answer(w, l3.id); assert.equal(r.body.mastery.state, 'mastered');
  s = (await w.call('GET', `/api/documents/${w.id}`)).body.summary; assert.equal(s.mastery.retained, 1); assert.ok(s.coverage.attempted < s.coverage.concepts);
  now += 400 * DAY; assert.equal((await w.call('GET', '/api/overview')).body.due.length, 1); assert.equal((await study(w, { scope: 'review' })).body.question.conceptId, c.id); await w.close();
});
test('nothing is silently left out when the AI skips passages or invents sources', async () => {
  const w = await ready();
  w.ai.over.concepts = (u) => ({ concepts: [{ name: 'Only one', statement: 'Something about nothing at all here.', kind: 'fact', importance: 'core', units: ['U99'], currency: 'fine', currency_note: '' }, ...w.ai.concepts(u).concepts.slice(0, 1)] });
  const id = (await w.call('POST', '/api/documents/text', { title: 'T', mode: 'cloud', text: 'Plants make sugar from sunlight and water in their leaves.\n\nRoots draw minerals from the surrounding soil every single day.\n\nBees carry pollen between flowers, which lets many plants produce seeds.' })).body.id; await w.drain();
  const d = (await w.call('GET', `/api/documents/${id}`)).body; assert.equal(d.summary.coverage.passages, 3); assert.equal(d.summary.coverage.passagesMapped, 3);
  assert.ok(!d.concepts.some((c: any) => c.name === 'Only one')); const all = d.concepts.map((c: any) => c.statement).join(' '); for (const x of ['sunlight', 'minerals', 'pollen']) assert.match(all, new RegExp(x)); assert.ok(d.concepts.some((c: any) => c.origin === 'safety_net')); await w.close();
});
test('prioritised mode leaves details out of new questions but still lists them', async () => {
  const w = await ready(); w.db.run('UPDATE concepts SET importance=1 WHERE idx=1'); await w.call('PATCH', `/api/documents/${w.id}`, { coverageMode: 'prioritised' });
  const det = w.db.one('SELECT id FROM concepts WHERE idx=1')!.id; const seen: string[] = []; for (let i = 0; i < 40; i++) { const q = (await study(w, { exclude: seen })).body.question; if (!q) break; assert.notEqual(q.conceptId, det); seen.push(q.id); } assert.ok(seen.length > 3);
  assert.ok((await w.call('GET', `/api/documents/${w.id}`)).body.concepts.some((c: any) => c.id === det)); await w.close();
});
test('at a limit it moves to another provider first, then a second key, and gives up cleanly', async () => {
  const w = await ready(); const p = w.db.one('SELECT id FROM profiles')!.id;
  await w.call('POST', '/api/ai/keys', { provider: 'groq', key: 'gsk_' + 'b'.repeat(30), model: 'm1' }); await w.call('POST', '/api/ai/keys', { provider: 'gemini', key: 'AIza' + 'c'.repeat(35), model: 'gemini-flash-x' }); await w.call('POST', '/api/ai/keys', { provider: 'openai', key: 'sk-' + 'd'.repeat(35), model: 'paid' });
  w.ai.calls = []; w.ai.fail = (pr, k) => (k!.includes('ccc') || k!.includes('aaa') ? new AiError('quota', 'daily') : null);
  const q = w.db.one("SELECT id FROM questions WHERE level=3")!.id; const r = await answer(w, q); assert.equal(r.status, 200); assert.match(r.body.marking.switched, /Groq/);
  assert.deepEqual(w.ai.calls.map((c) => c.provider + c.key!.at(-1)), ['groqa', 'geminic', 'groqb']);
  w.ai.calls = []; w.ai.fail = () => new AiError('down', 'x'); await answer(w, q, { answer: 'A different answer this time, about running it on your own servers' }); assert.deepEqual(w.ai.calls.map((c) => c.provider), ['groq'], 'resting keys are not called again');
  assert.ok(!w.ai.calls.some((c) => c.provider === 'openai'), 'a paid key is never used without permission'); assert.ok(p); await w.close();
});
test('marking waits out a short limit; background work does not hold it up', async () => {
  const w = await ready(); let n = 0; const waits: number[] = []; w.router.sleep = async (ms: number) => { waits.push(ms); w.db.run('UPDATE api_keys SET cooldown_until=0'); };
  w.ai.fail = () => (n++ ? null : new AiError('rate', 'per minute', 40)); const r = await answer(w, w.db.one('SELECT id FROM questions WHERE level=3')!.id);
  assert.equal(r.body.marking.by, 'groq:m1'); assert.ok(waits[0] > 39_000 && waits[0] < 66_000); await w.close();
});
test('jobs are matched to models: the small Gemini model drafts, Groq marks, and a busy provider is tried again', async () => {
  const w = await ready(); await w.call('POST', '/api/ai/keys', { provider: 'gemini', key: 'AIza' + 'c'.repeat(35), model: 'gemini-flash-lite-latest' }); w.ai.calls = []; let n = 0;
  w.ai.fail = (p) => { if (p === 'gemini' && n++ < 2) { const e = new AiError('down', 'high demand'); e.busy = true; return e; } return null; };
  w.jobs.wantQuestions(w.id, [w.db.one('SELECT id FROM concepts')!.id], [6]); await w.drain(); assert.deepEqual(w.ai.calls.map((c) => c.provider), ['gemini', 'gemini', 'gemini']);
  w.ai.calls = []; await answer(w, w.db.one('SELECT id FROM questions WHERE level=3')!.id); assert.deepEqual(w.ai.calls.map((c) => c.provider), ['groq']); await w.close();
});
test('unusable AI questions are asked for again; built-in ones are only a labelled last resort', async () => {
  const w = await ready(); const c = w.db.one('SELECT id FROM concepts')!.id; let n = 0;
  w.ai.over.questions = (u) => { const r = w.ai.questions(u); return n++ < 2 ? { questions: r.questions.map((q) => ({ ...q, points: ['Bananas ripen in kitchens'] })) } : r; };
  w.jobs.wantQuestions(w.id, [c], [6]); await w.drain(); assert.equal(w.db.one('SELECT origin FROM questions WHERE concept_id=? AND level=6', c)!.origin, 'ai');
  w.ai.over.questions = (u) => ({ questions: w.ai.questions(u).questions.map((q) => ({ ...q, points: ['Bananas ripen in kitchens'] })) }); w.jobs.wantQuestions(w.id, [c], [7]); await w.drain(); assert.equal(w.db.one('SELECT origin FROM questions WHERE concept_id=? AND level=7', c)!.origin, 'builtin'); await w.close();
});
test('when no AI can answer, marking falls back honestly and is not counted as proof', async () => {
  const w = await ready(); w.ai.fail = () => new AiError('quota', 'daily'); const q = w.db.one('SELECT id, reference FROM questions WHERE level=3')!;
  const r = await answer(w, q.id, { answer: q.reference + ' and more words of my own to be sure' }); assert.equal(r.body.marking.by, 'builtin'); assert.match(r.body.marking.notice, /rough guide/); assert.equal(r.body.mastery.depth, 0); await w.close();
});
test('background work waits at a limit and continues from the same place', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'B', password: 'long enough' }); await w.call('POST', '/api/ai/keys', { provider: 'groq', key: 'gsk_' + 'a'.repeat(30), model: 'm1' });
  w.ai.fail = () => new AiError('quota', 'daily'); const id = (await w.call('POST', '/api/documents/text', { title: 'T', mode: 'cloud', text: 'Plants make sugar from sunlight and water in their leaves. '.repeat(3) })).body.id; await w.drain();
  let j = (await w.call('GET', `/api/documents/${id}`)).body.jobs[0]; assert.equal(j.state, 'waiting'); assert.ok(j.retry_at > Date.now());
  w.ai.fail = null; w.db.run("UPDATE api_keys SET cooldown_until=0"); await w.close(); const w2 = await world(w.dir, w.ai, w.master); w2.setCookie(w.getCookie()); await w2.call('POST', `/api/jobs/${j.id}/retry`, {}); await w2.drain();
  const d = (await w2.call('GET', `/api/documents/${id}`)).body; assert.equal(d.jobs.length, 0); assert.ok(d.concepts.length); await w2.close();
});
test('no key at all: the whole journey works with the built-in engine', async () => {
  const w = await ready({ key: false }); assert.equal(w.ai.calls.length, 0); const d = (await w.call('GET', `/api/documents/${w.id}`)).body; assert.ok(d.concepts.length >= 8);
  let q = (await study(w, { difficulty: 'beginner' })).body.question; if (!q) { await w.drain(); q = (await study(w, { difficulty: 'beginner' })).body.question; } assert.ok(q); const r = await answer(w, q.id, q.choices ? { mode: 'mcq', choice: 0, answer: '' } : {}); assert.equal(r.status, 200); assert.ok(r.body.mastery.depth <= 2); await w.close();
});
test('private documents never reach a cloud provider', async () => {
  const w = await ready(); w.ai.calls = []; const id = (await w.call('POST', '/api/documents/text', { title: 'S', mode: 'private', text: 'Our secret recipe uses two spoons of cardamom in every single batch.' })).body.id; await w.drain();
  assert.equal(w.ai.calls.length, 0); assert.match((await w.call('GET', `/api/documents/${id}`)).body.jobs[0].message, /Ollama/); await w.close();
});
test('misconceptions are remembered, tutoring steps down and returns, and a dispute never lowers a mark', async () => {
  const w = await ready(); const q = w.db.one('SELECT id, concept_id FROM questions WHERE level=3')!;
  let r = await answer(w, q.id, { answer: 'WRONG it only ever runs inside the public cloud', felt: 4 }); assert.equal(r.body.marking.category, 'wrong'); assert.equal(r.body.mastery.state, 'revise'); assert.ok(r.body.mastery.overconfident);
  await answer(w, q.id, { answer: 'WRONG it only ever runs inside the public cloud' }); assert.equal(w.db.one('SELECT times FROM misconceptions')!.times, 2);
  const t = (await w.call('POST', `/api/attempts/${r.body.attempt}/tutor`, {})).body; assert.equal(t.back.id, q.id); assert.equal(t.question.origin, 'tutor');
  const before = w.db.one('SELECT score FROM attempts WHERE id=?', r.body.attempt)!.score; w.ai.over.marking = (u) => w.ai.marking(u.replaceAll('WRONG', '')); const x = await w.call('POST', `/api/attempts/${r.body.attempt}/dispute`, { reason: 'please look' });
  assert.ok(x.body.marking.score >= before); assert.equal(x.body.marking.certainty, 'low'); assert.equal((await w.call('POST', `/api/attempts/${r.body.attempt}/dispute`, {})).status, 400);
  r = await answer(w, q.id); assert.equal(w.db.one('SELECT resolved FROM misconceptions')!.resolved, 1); await w.close();
});
test('question control: edit, bookmark, skip, replace, switch to choices, reveal rules', async () => {
  const w = await ready(); const q = w.db.one('SELECT id FROM questions WHERE level=3')!.id;
  await w.call('PATCH', `/api/questions/${q}`, { prompt: 'My own wording of it?', bookmarked: true }); let row = (await w.call('GET', `/api/questions?doc=${w.id}`)).body.find((x: any) => x.id === q); assert.equal(row.prompt, 'My own wording of it?'); assert.ok(row.bookmarked && row.edited);
  const o = (await w.call('POST', `/api/questions/${q}/options`, {})).body; assert.equal(o.choices.length, 4); assert.ok(!JSON.stringify(o).includes('correct'));
  assert.equal((await w.call('POST', `/api/questions/${q}/skip`, {})).status, 200); const n = await w.call('POST', `/api/questions/${q}/replace`, { reason: 'unclear' }); assert.equal(n.status, 200); assert.notEqual(n.body.id, q); await w.close();
});
test('profiles are separate, and requests from elsewhere are refused', async () => {
  const w = await ready(); const mine = w.getCookie(); const q = w.db.one('SELECT id, concept_id FROM questions')!;
  w.setCookie(''); assert.equal((await w.call('GET', '/api/documents')).status, 401); await w.call('POST', '/api/profiles', { name: 'Ravi', password: 'other password' });
  for (const [m, u] of [['GET', `/api/documents/${w.id}`], ['DELETE', `/api/documents/${w.id}`], ['GET', `/api/questions?doc=${w.id}`], ['GET', `/api/concepts/${q.concept_id}`], ['POST', `/api/questions/${q.id}/skip`]]) assert.equal((await w.call(m, u, m === 'POST' ? {} : undefined)).status, 404, u);
  assert.equal((await w.call('GET', '/api/overview')).body.summary.coverage.concepts, 0); w.setCookie(mine);
  assert.equal((await w.call('GET', '/api/documents', undefined, { host: 'evil.example' })).status, 403); assert.equal((await w.call('GET', '/api/documents', undefined, { origin: 'http://evil.example' })).status, 403); assert.equal((await w.call('DELETE', `/api/documents/${w.id}`, undefined, { 'x-suprasuta': '' })).status, 403);
  assert.equal((await w.call('POST', '/api/login', { name: 'Asha', password: 'nope' })).status, 401); for (let i = 0; i < 5; i++) await w.call('POST', '/api/login', { name: 'Asha', password: 'nope' }); assert.equal((await w.call('POST', '/api/login', { name: 'Asha', password: 'long enough' })).status, 429); await w.close();
});
test('keys are never returned, deletion removes everything, bad files are refused', async () => {
  const w = await ready(); assert.ok(!JSON.stringify((await w.call('GET', '/api/ai')).body).includes('aaaaaa')); assert.ok(!JSON.stringify((await w.call('GET', '/api/me/export')).body).includes('v1.')); assert.ok(!w.db.one('SELECT blob FROM api_keys')!.blob.includes('aaaa'));
  assert.equal((await w.upload('x.exe', Buffer.from('MZ'))).status, 400); assert.equal((await w.upload('x.pdf', Buffer.from('hello'))).status, 400); assert.equal((await w.upload('e.txt', Buffer.alloc(0))).status, 400);
  assert.equal((await w.call('DELETE', `/api/documents/${w.id}`)).status, 200); for (const t of ['units', 'concepts', 'questions', 'jobs', 'pages_done']) assert.equal(w.db.one(`SELECT count(*) n FROM ${t}`)!.n, 0, t); await w.close();
});
test('processing: large ranges need confirmation, and "as I progress" adds the next pages', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'C', password: 'long enough' }); await w.call('POST', '/api/ai/keys', { provider: 'groq', key: 'gsk_' + 'a'.repeat(30), model: 'm1' });
  const text = Array.from({ length: 400 }, (_, i) => `Fact number ${i} says that item${i} connects widget${i} with gadget${i} through link${i} because of reason${i}. ${`filler${i} `.repeat(30)}.`).join('\n\n');
  const id = (await w.call('POST', '/api/documents/text', { title: 'Long', mode: 'cloud', text })).body.id; await w.drain(); let d = (await w.call('GET', `/api/documents/${id}`)).body; assert.ok(d.pages > 20); assert.equal(d.summary.coverage.pagesProcessed, 5);
  assert.equal((await w.call('POST', `/api/documents/${id}/process`, { from: 9, to: 8 })).status, 400);
  await w.call('PATCH', `/api/documents/${id}`, { autoContinue: true }); await w.drain(); assert.equal((await w.call('GET', `/api/documents/${id}`)).body.summary.coverage.pagesProcessed, 5);
  const p = w.db.one('SELECT id FROM profiles')!.id; for (const c of w.db.all('SELECT id FROM concepts')) { const q = w.db.one('SELECT * FROM questions WHERE concept_id=?', c.id) ?? null; if (!q) { w.jobs.wantQuestions(id, [c.id], [3]); } } await w.drain(); for (const q of w.db.all('SELECT * FROM questions WHERE level=3')) await answer(w, q.id); await w.drain(); assert.ok(p);
  d = (await w.call('GET', `/api/documents/${id}`)).body; assert.ok(d.summary.coverage.pagesProcessed >= 10); await w.close();
});

const aiCalls = (w: any) => w.ai.calls.length;
test('each book has its own folder with the original, its questions and the answers', async () => {
  const w = await ready(); await w.call('POST', '/api/documents/text', { title: 'CON: my/topic?', mode: 'cloud', text: 'Plants make sugar from sunlight and water in their leaves every single day.' }); await w.drain();
  await answer(w, w.db.one('SELECT id FROM questions WHERE level=3')!.id); w.lib.flush(); const root = path.join(w.dir, 'QnA');
  assert.deepEqual(readdirSync(root).sort(), ['CON my topic', 'book']); assert.deepEqual(readdirSync(path.join(root, 'book')).sort(), ['My answers.md', 'Questions and answers.md', 'book.pdf', 'progress.json', 'qna.json']);
  assert.ok(readFileSync(path.join(root, 'book', 'book.pdf')).equals(readFileSync(path.join(import.meta.dirname, 'fixture.pdf')))); assert.match(readFileSync(path.join(root, 'book', 'Questions and answers.md'), 'utf8'), /Answer: /); assert.match(readFileSync(path.join(root, 'book', 'My answers.md'), 'utf8'), /> It lets you run Azure/);
  assert.ok(!readFileSync(path.join(root, 'book', 'qna.json'), 'utf8').includes('gsk_')); await w.close();
});
test('practising again: every saved question, in sets, with no AI to ask them and none to repeat a mark', async () => {
  const w = await ready(); const total = w.db.one("SELECT count(*) n FROM questions WHERE status='active'")!.n; const calls = aiCalls(w), jobs = w.db.one('SELECT count(*) n FROM jobs')!.n; const seen: string[] = []; let prev = '';
  for (;;) { const r = (await study(w, { scope: 'again', which: 'all', exclude: seen })).body; if (!r.question) { assert.equal(r.waiting, false); break; } if (seen.length < 4) assert.notEqual(r.question.conceptId, prev); prev = r.question.conceptId; seen.push(r.question.id); }
  assert.equal(seen.length, total); assert.equal(new Set(seen).size, total); assert.equal(aiCalls(w), calls); assert.equal(w.db.one('SELECT count(*) n FROM jobs')!.n, jobs);
  const q = w.db.one('SELECT id FROM questions WHERE level=3')!.id; await answer(w, q, { answer: 'WRONG it only ever runs inside the public cloud' }); const one = aiCalls(w); const rep = await answer(w, q, { answer: 'WRONG it only ever runs inside the public cloud ', again: true }); assert.equal(aiCalls(w), one); assert.match(rep.body.marking.notice, /earlier mark was reused/);
  await answer(w, q, { answer: 'A different answer about machines that you own yourself', saveTokens: true }); assert.equal(aiCalls(w), one);
  await answer(w, q, { answer: 'WRONG again but said in some other words' }); const p = (await w.call('GET', '/api/practise')).body; assert.deepEqual([p.all.all, p.all.hard, p.all.unanswered], [total, 1, total - 1]); assert.equal((await study(w, { scope: 'again', which: 'hard' })).body.question.id, q); await w.close();
});
test('adding the same file again, or after taking it out, reuses everything without AI', async () => {
  const w = await ready(); const pdf = readFileSync(path.join(import.meta.dirname, 'fixture.pdf')); await answer(w, w.db.one('SELECT id FROM questions WHERE level=3')!.id); const n = w.db.one('SELECT count(*) n FROM questions')!.n, calls = aiCalls(w);
  let r = await w.upload('other name.pdf', pdf); assert.equal(r.body.id, w.id); assert.match(r.body.note, /already have/);
  assert.equal((await w.call('DELETE', `/api/documents/${w.id}`)).status, 200); assert.equal((await w.call('GET', '/api/documents')).body.length, 0); assert.equal((await w.call('GET', '/api/saved')).body[0].questions, n);
  r = await w.upload('book.pdf', pdf, 'private'); await w.drain(); const d = (await w.call('GET', `/api/documents/${r.body.id}`)).body; assert.match(r.body.note, /brought back/); assert.equal(d.mode, 'private', 'the new privacy choice wins'); assert.equal(d.summary.performance.answers, 1); assert.equal(d.summary.mastery.understands, 1); assert.equal(w.db.one('SELECT count(*) n FROM questions')!.n, n); assert.equal(aiCalls(w), calls);
  await w.call('DELETE', `/api/documents/${d.id}?erase=1`); assert.equal(readdirSync(path.join(w.dir, 'QnA')).length, 0); await w.close();
});
test('questions survive even if the database is lost; progress stays with its owner', async () => {
  const w = await ready(); await answer(w, w.db.one('SELECT id FROM questions WHERE level=3')!.id); const n = w.db.one('SELECT count(*) n FROM questions')!.n; await w.close();
  const v = await world(); await v.call('POST', '/api/profiles', { name: 'New', password: 'long enough' }); const { cpSync } = await import('node:fs'); cpSync(path.join(w.dir, 'QnA'), path.join(v.dir, 'QnA'), { recursive: true });
  const s = (await v.call('GET', '/api/saved')).body; assert.equal(s.length, 1); const id = (await v.call('POST', '/api/saved/open', { folder: s[0].key })).body.id; const d = (await v.call('GET', `/api/documents/${id}`)).body; assert.equal(v.db.one('SELECT count(*) n FROM questions')!.n, n); assert.equal(d.summary.performance.answers, 0); assert.equal(v.ai.calls.length + 0, 0);
  for (const folder of ['../files', '..', 'nope', 'book/../book']) assert.equal((await v.call('POST', '/api/saved/open', { folder })).status, 404); await v.close();
});
test("another profile's saved folders are not shown, and a damaged one is ignored", async () => {
  const w = await ready(); await w.call('DELETE', `/api/documents/${w.id}`); const mine = w.getCookie(); w.setCookie(''); await w.call('POST', '/api/profiles', { name: 'Ravi', password: 'other password' }); assert.equal((await w.call('GET', '/api/saved')).body.length, 0); assert.equal((await w.call('POST', '/api/saved/open', { folder: 'book' })).status, 404);
  w.setCookie(mine); assert.equal((await w.call('GET', '/api/saved')).body.length, 1); await w.close(); writeFileSync(path.join(w.dir, 'QnA', 'book', 'qna.json'), '{"app":'); const x = await world(w.dir, w.ai, w.master); x.setCookie(mine); assert.equal((await x.call('GET', '/api/saved')).body.length, 0); await x.close();
});
test('books added before the library existed are moved into folders with nothing lost', async () => {
  const w = await ready(); const { renameSync, rmSync } = await import('node:fs'); renameSync(path.join(w.dir, 'QnA', 'book', 'book.pdf'), path.join(w.dir, 'files', `${w.id}.pdf`)); w.lib.flush(); rmSync(path.join(w.dir, 'QnA', 'book'), { recursive: true }); w.db.run('UPDATE documents SET folder=NULL, hash=NULL, file=?', `${w.id}.pdf`);
  const n = w.db.one('SELECT count(*) n FROM questions')!.n; await w.lib.migrate(); assert.ok(existsSync(path.join(w.dir, 'QnA', 'book', 'book.pdf'))); assert.ok(existsSync(path.join(w.dir, 'QnA', 'book', 'qna.json'))); assert.equal(w.db.one('SELECT count(*) n FROM questions')!.n, n); assert.equal(readdirSync(path.join(w.dir, 'files')).length, 0); assert.equal((await w.upload('b.pdf', readFileSync(path.join(import.meta.dirname, 'fixture.pdf')))).body.id, w.id); await w.close();
});
const tone = (sec: number, loud = 0.3) => { const n = sec * 16000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 9) * loud * 32767 * (Math.floor(i / 4000) % 3 ? 1 : 0.01)), 44 + i * 2); return b; };
const hear = (w: any, q: string, b: Buffer) => w.call('POST', `/api/questions/${q}/hear`, b, { 'content-type': 'audio/wav' });
test('voice: turned into words, silence refused, never kept, and a private document never goes to the cloud', async () => {
  const w = await ready(); const q = w.db.one('SELECT id FROM questions WHERE level=3')!.id; const r = await hear(w, q, tone(2)); assert.equal(r.status, 200); assert.match(r.body.text, /machines that you own/);
  assert.equal((await hear(w, q, tone(2, 0))).status, 422); assert.equal((await hear(w, q, Buffer.from('nope'))).status, 422); assert.equal((await hear(w, q, tone(320))).status, 413); assert.equal(w.voice.heard, 1);
  const a = await answer(w, q, { mode: 'voice', answer: r.body.text }); assert.equal(a.body.mastery.depth, 3, 'a spoken explanation proves as much as a typed one');
  await w.call('PUT', '/api/settings', { voice: 'cloud' }); await w.call('PATCH', `/api/documents/${w.id}`, { mode: 'private' }); const real = globalThis.fetch; let out = 0; globalThis.fetch = (async () => { out++; throw new Error('no'); }) as any; try { const p = await hear(w, q, tone(2)); assert.equal(p.status, 422); assert.match(p.body.error, /private/); assert.equal(out, 0); } finally { globalThis.fetch = real; } await w.close();
});
test('long recordings are cut at pauses with nothing lost', async () => {
  const { split } = await import('../server/voice.ts'); const a = Float32Array.from({ length: 16000 * 70 }, (_, i) => (Math.floor(i / 16000) % 9 === 8 ? 0 : Math.sin(i / 7) * 0.4)); const p = split(a); assert.equal(p.reduce((n, x) => n + x.length, 0), a.length); assert.ok(p.every((x) => x.length <= 28 * 16000)); for (const x of p.slice(0, -1)) assert.equal(Math.abs(x.at(-1)!), 0);
});
test('focus sessions keep counts, parked thoughts and reflections, per profile', async () => {
  const w = await ready(); const { id } = (await w.call('POST', '/api/focus', { doc: w.id, minutes: 25 })).body; await w.call('PATCH', `/api/focus/${id}`, { active: 600, answered: 4, pauses: 1, paused: 30, distractions: [{ text: 'call the bank', at: 90 }] }); await w.call('PATCH', `/api/focus/${id}`, { concentration: 4, reflection: { difficult: 'pricing' }, ended: true });
  const f = (await w.call('GET', '/api/focus')).body; assert.deepEqual(f.totals, { sessions: 1, minutes: 10, answered: 4, distractions: 1, urges: 0, concentration: 4 }); assert.equal(f.sessions[0].reflection.difficult, 'pricing'); await w.call('DELETE', `/api/documents/${w.id}?erase=1`); assert.equal((await w.call('GET', '/api/focus')).body.sessions.length, 1);
  w.setCookie(''); await w.call('POST', '/api/profiles', { name: 'R', password: 'other password' }); assert.equal((await w.call('GET', '/api/focus')).body.sessions.length, 0); assert.equal((await w.call('PATCH', `/api/focus/${id}`, { answered: 9 })).status, 404); await w.close();
});
test('books can be kept in a chosen place, moved there and back, and found again', async () => {
  const w = await ready(); const mine = path.join(w.dir + '-mine', 'My Books'); const n = w.db.one('SELECT count(*) n FROM questions')!.n; let r = await w.call('POST', '/api/place', { path: mine, move: true }); assert.equal(r.status, 200); assert.deepEqual(r.body.problems, []); assert.equal(r.body.path, path.join(mine, 'QnA-Built-by-apps')); assert.ok(existsSync(path.join(mine, 'QnA-Built-by-apps', 'book', 'book.pdf'))); assert.ok(!existsSync(path.join(w.dir, 'QnA', 'book')));
  await w.call('POST', '/api/documents/text', { title: 'Notes', mode: 'builtin', text: 'Bees carry pollen between flowers, which lets many plants produce seeds.' }); await w.drain(); w.lib.flush(); assert.ok(existsSync(path.join(mine, 'QnA-Built-by-apps', 'Notes', 'qna.json'))); assert.equal((await w.call('POST', `/api/documents/${w.id}/process`, { from: 1, to: 5 })).status, 400, 'finished pages are not paid for twice');
  await w.call('DELETE', `/api/documents/${w.id}`); await w.call('POST', '/api/place', { path: null }); const s = (await w.call('GET', '/api/saved')).body; assert.equal(s.length, 1, 'found in the earlier place'); const id = (await w.call('POST', '/api/saved/open', { folder: s[0].key })).body.id; assert.equal(w.db.one('SELECT count(*) n FROM questions WHERE document_id=?', id)!.n, n); assert.equal((await w.app.inject({ url: `/api/documents/${id}/file`, headers: { host: 'localhost:4780', cookie: w.getCookie() } })).statusCode, 200);
  r = await w.call('POST', '/api/place', { path: null, move: true }); assert.deepEqual(readdirSync(path.join(w.dir, 'QnA')).sort(), ['Notes', 'book']); for (const bad of ['relative/x', '/etc/x', path.join(w.dir, 'files', 'x'), '/proc']) assert.equal((await w.call('POST', '/api/place', { path: bad })).status, 400, bad); await w.close();
});

test('focus length grows only after good sessions, and shrinks without blame', async () => {
  const { nextLength } = await import('../server/learn/focus-plan.ts'); const p = (planned: number, share: number, concentration: number | null, distractions = 0) => ({ planned, active: planned * 60 * share, concentration, distractions, ended: true });
  assert.equal(nextLength([], 15).minutes, 15); assert.equal(nextLength([p(10, 1, 4)]).minutes, 15); assert.equal(nextLength([p(10, 1, 2)]).minutes, 5); assert.equal(nextLength([p(20, 0.4, null)]).minutes, 15); assert.equal(nextLength([p(20, 1, 4, 6)]).minutes, 20); assert.equal(nextLength([p(20, 1, null)]).minutes, 20); assert.equal(nextLength([p(5, 0.1, 1)]).minutes, 5); assert.equal(nextLength([p(90, 1, 5)]).minutes, 60);
});
test('four-week plan counts days practised, so a missed week resets nothing', async () => {
  const w = await ready(); let now = Date.now(); w.study.clock = () => now; assert.equal((await w.call('GET', '/api/focus')).body.plan, null); assert.equal((await w.call('PUT', '/api/focus/plan', { why: 'for me', minutes: 10, rules: [{ when: 'I reach for my phone', then: 'I will wait' }] })).status, 200);
  const did = async (ago: number) => { const { id } = (await w.call('POST', '/api/focus', { doc: w.id, minutes: 10 })).body; await w.call('PATCH', `/api/focus/${id}`, { active: 600, answered: 2, concentration: 4, goal: 'pricing', goal_met: 2, urges: 1, reflection: { pulls: ['phone'] }, ended: true }); w.db.run('UPDATE focus SET started_at=? WHERE id=?', new Date(now - ago * DAY).toISOString(), id); };
  now += 20 * DAY; await did(12); await did(3); let f = (await w.call('GET', '/api/focus')).body; assert.deepEqual([f.day, f.daysDone, f.doneToday, f.pulls.phone, f.totals.urges], [3, 2, false, 2, 2]); await did(0); f = (await w.call('GET', '/api/focus')).body; assert.deepEqual([f.day, f.daysDone, f.doneToday, f.next.minutes], [3, 3, true, 15]);
  assert.ok(!('focusPlan' in (await w.call('GET', '/api/settings')).body), 'private reasons are not mirrored to the browser'); assert.equal((await w.call('PUT', '/api/focus/plan', { why: '', minutes: 1, rules: [] })).status, 400); await w.close();
});
test('exercises: recall is compared without AI, results are kept, and mastery is untouched', async () => {
  const w = await ready(); const calls = aiCalls(w); const p = (await w.call('GET', `/api/focus/passage?doc=${w.id}`)).body.units; assert.ok(p.length); const all = await w.call('POST', '/api/focus/recall', { doc: w.id, units: p.map((u: any) => u.id), text: p.map((u: any) => u.text).join(' ') }); assert.equal(all.body.score, 100); assert.equal((await w.call('POST', '/api/focus/recall', { doc: w.id, units: [p[0].id], text: 'bananas and trains' })).body.score, 0);
  await w.call('POST', '/api/drills', { kind: 'breath', score: 80, detail: { sets: 5, say: 'x' } }); assert.equal((await w.call('GET', '/api/drills')).body.length, 1); assert.equal((await w.call('GET', '/api/focus')).body.warmedUp, true); assert.equal(aiCalls(w), calls); assert.equal(w.db.one('SELECT count(*) n FROM attempts')!.n, 0); await w.close();
});
test('brain: pictures come back when due, belong to one profile, are exported, and never touch mastery or AI', async () => {
  const w = await ready(), calls = aiCalls(w); let t = Date.now(); w.study.clock = () => t; const post = (kind: string, data: any) => w.call('POST', '/api/brain', { kind, data }), list = async () => (await w.call('GET', '/api/brain')).body;
  const id = (await post('picture', { cue: 'Azure Local', answer: 'Runs on your own servers', picture: 'A pink cloud asleep on my sofa', uses: [1, 6] })).body.id; assert.equal((await list())[0].isDue, false); t += 2 * DAY; assert.equal((await list())[0].isDue, true);
  assert.equal((await w.call('POST', `/api/brain/${id}/review`, { how: 'good' })).status, 200); const a = (await list())[0]; assert.equal(a.isDue, false); t = Date.parse(a.due) + 1; const gap = t; await w.call('POST', `/api/brain/${id}/review`, { how: 'good' }); assert.ok(Date.parse((await list())[0].due) - gap > 5 * DAY, 'gaps grow'); t = Date.parse((await list())[0].due) + 1; await w.call('POST', `/api/brain/${id}/review`, { how: 'forgot' }); assert.ok(Date.parse((await list())[0].due) - t < 4 * DAY, 'forgotten comes back soon');
  const h = (await post('wish', { wish: 'finish', obstacle: 'tired', then: 'rest' })).body.id; assert.equal((await w.call('PUT', `/api/brain/${h}`, { data: { wish: 'finish', obstacle: 'tired', then: 'five minutes' } })).status, 200); assert.equal((await w.call('POST', `/api/brain/${h}/review`, { how: 'good' })).status, 400);
  for (const [k, d] of [['picture', { cue: '', answer: 'x', picture: 'y' }], ['route', { name: 'x', stops: [] }], ['balance', { day: 'yesterday', done: [] }], ['other', {}]] as const) assert.equal((await post(k, d)).status, 400, k);
  w.db.insert('profiles', { ...w.db.one('SELECT * FROM profiles LIMIT 1')!, id: 'other', name: 'Other' }); w.db.run("UPDATE brain SET profile_id='other' WHERE id=?", h); assert.equal((await list()).length, 1); for (const [m, u] of [['DELETE', ''], ['PUT', ''], ['POST', '/review']]) assert.equal((await w.call(m, `/api/brain/${h}${u}`, { data: {}, how: 'good' })).status, 404);
  await w.call('POST', '/api/drills', { kind: 'words', score: 90, detail: { level: 2, method: 'picture' } }); assert.deepEqual((({ level, method }: any) => ({ level, method }))((await w.call('GET', '/api/drills')).body.at(-1)), { level: 2, method: 'picture' }); assert.equal((await w.call('POST', '/api/drills', { kind: 'nope', score: 1, detail: {} })).status, 400);
  assert.equal((await w.call('DELETE', `/api/brain/${id}`)).status, 200); assert.equal((await list()).length, 0); assert.equal(aiCalls(w), calls); assert.equal(w.db.one('SELECT count(*) n FROM attempts')!.n, 0); await w.close();
});
