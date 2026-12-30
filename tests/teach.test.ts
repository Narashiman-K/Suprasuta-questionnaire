import assert from 'node:assert/strict'; import { test } from 'node:test'; import { AiError } from '../server/ai/llm.ts'; import { givesAway, howShown, plainQuestion } from '../server/teach.ts'; import { world } from './helpers.ts';
const TEXT = '# Photosynthesis\n\nPhotosynthesis is the process by which plants turn sunlight, water and carbon dioxide into sugar and oxygen. Chlorophyll in the chloroplasts absorbs mostly red and blue light, which is why leaves look green. Without photosynthesis most food chains would collapse, because plants feed nearly every other living thing.\n';
async function start(mode = 'cloud', key = true) { const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); if (key) await w.call('POST', '/api/ai/keys', { provider: 'groq', key: 'gsk_' + 'a'.repeat(30), model: 'm1' }); const id = (await w.call('POST', '/api/documents/text', { title: 'Plants', text: TEXT, mode })).body.id; await w.drain(); const c = (await w.call('GET', `/api/documents/${id}`)).body.concepts[0]; return { ...w, id, c, talk: async () => (await w.call('POST', '/api/teach', { concept: c.id })).body.id as string }; }
const user = (at: number, ...t: string[]) => t.map((text, i) => ({ who: i % 2 ? 'beginner' as const : 'you' as const, text, at: String(at + i) }));

test('a beginner never gives the answer away', () => {
  const pts = ['Chlorophyll absorbs red and blue light', 'Sugar is made from water and carbon dioxide'];
  assert.equal(givesAway('Is it because chlorophyll absorbs red light?', pts, 'Plants make food from the sun'), true); assert.equal(givesAway('Why are leaves green, then?', pts, 'Plants make food from the sun'), false);
  assert.equal(givesAway('What does chlorophyll do when it absorbs light?', pts, 'Chlorophyll absorbs light'), false, 'words the learner used are theirs');
});
test('without AI the beginner asks about hard words, examples and reasons, and never repeats', () => {
  const about = 'Photosynthesis turns sunlight into sugar in the chloroplasts'; let t = user(1, 'Plants use photosynthesis in their chloroplasts to make sugar.'); const seen = new Set<string>();
  const one = plainQuestion(t, about)!; assert.match(one.text, /You said “(photosynthesis|chloroplasts)”/); for (let i = 0; i < 9; i++) { const q = plainQuestion(t, about); if (!q) break; assert.ok(!seen.has(q.text), q.text); seen.add(q.text); t = [...t, { who: 'beginner', text: q.text, at: 'x' }, { who: 'you', text: 'It just does.', at: 'y' }]; } assert.ok(seen.size >= 4 && seen.size <= 5);
});
test('clear at once, or only after a question', () => {
  const m: any = { by: 'groq:x', points: [{ verdict: 'shown', evidence: ['S1'] }, { verdict: 'shown', evidence: ['S1', 'S3'] }, { verdict: 'partial', evidence: ['S2'] }] }, t = user(1, 'First thing. Second thing.', 'Why?', 'Because of the third.'); assert.deepEqual(howShown(m, ['a', 'b', 'c'], t), ['alone', 'asked', null]);
});
test('teaching: conversation, report, proof, revision, and teaching again', async () => {
  const w = await start(), id = await w.talk(); assert.equal(await w.talk(), id, 'the unfinished conversation is carried on'); let t = (await w.call('GET', `/api/teach/${id}`)).body; assert.equal(t.turns.length, 0); assert.ok(!('points' in t) && !JSON.stringify(t).includes('chloroplast'), 'the checklist is not shown');
  assert.equal((await w.call('POST', `/api/teach/${id}/finish`, { felt: 3 })).status, 400, 'nothing said yet'); t = (await w.call('POST', `/api/teach/${id}/say`, { text: 'Plants make their own food out of sunshine and air, like a tiny kitchen in each leaf.' })).body; assert.equal(t.turns.length, 2); assert.equal(t.turns[1].who, 'beginner'); assert.equal(t.left, 5);
  assert.equal((await w.call('GET', '/api/teach')).body.open.length, 1); await w.call('POST', `/api/teach/${id}/say`, { text: 'Because otherwise the plant would starve and so would we.' }); t = (await w.call('POST', `/api/teach/${id}/say`, { text: 'That is all of it really, imagine a solar panel.' })).body; assert.equal(t.enough, true); assert.equal(t.turns.at(-1).who, 'you');
  assert.equal((await w.call('POST', `/api/teach/${id}/finish`, { felt: 9 })).status, 400); t = (await w.call('POST', `/api/teach/${id}/finish`, { felt: 3 })).body; assert.equal(t.done, true); assert.equal(t.result.marking.category, 'full'); assert.ok(t.how.every((x: any) => x === 'alone')); assert.equal(t.result.mastery.depth, 3, 'explaining in own words proves understanding, not more'); assert.ok(t.result.due); assert.match(t.got, /^So/);
  assert.equal((await w.call('POST', `/api/teach/${id}/say`, { text: 'More words after the end.' })).status, 400); assert.equal((await w.call('POST', `/api/teach/${id}/finish`, { felt: 1 })).body.result.attempt, t.result.attempt, 'marked once');
  const home = (await w.call('GET', '/api/teach')).body; assert.equal(home.open.length, 0); assert.equal(home.done.length, 1); assert.ok(!home.ideas.some((x: any) => x.id === w.c.id)); assert.notEqual(await w.talk(), id);
  const c = (await w.call('GET', `/api/concepts/${w.c.id}`)).body; assert.equal(c.evidence[0].proves, 'Understands'); assert.ok(!(await w.call('GET', '/api/brain')).body.length, 'not among the brain exercises');
  const next = (await w.call('POST', '/api/study/next', { doc: w.id, difficulty: 'examination', scope: 'again', exclude: [] })).body; assert.ok(!next.question || !/^Teach “/.test(next.question.prompt)); await w.close();
});
test('an AI that spoils, repeats or fails is replaced by a plain question', async () => {
  const w = await start(), id = await w.talk(); w.ai.over.beginner = () => ({ understood: 'So chlorophyll absorbs red and blue light in chloroplasts.', question: 'Is it chlorophyll in the chloroplasts that absorbs red and blue light?', kind: 'missing', enough: false });
  let t = (await w.call('POST', `/api/teach/${id}/say`, { text: 'Plants eat sunshine, somehow, with their leaves.' })).body; assert.ok(!/chlorophyll/i.test(JSON.stringify(t)), JSON.stringify(t.turns)); assert.equal(t.got, ''); assert.equal(t.turns[1].who, 'beginner');
  w.ai.fail = () => new AiError('down', 'down'); t = (await w.call('POST', `/api/teach/${id}/say`, { text: 'For example a tomato on my balcony grows only in the sun.' })).body; assert.equal(t.turns.length, 4); assert.ok(t.notice); assert.equal(t.turns[2].text.startsWith('For example'), true, 'nothing the learner said is lost'); await w.close();
});
test('with no AI at all it still works, and proves recall at most', async () => {
  const w = await start('builtin', false), id = await w.talk(); let t: any; for (let i = 0; i < 6; i++) { t = (await w.call('POST', `/api/teach/${id}/say`, { text: 'Plants turn sunlight, water and carbon dioxide into sugar and oxygen, which is the process of photosynthesis.' })).body; if (t.enough) break; } assert.equal(t.enough, true);
  t = (await w.call('POST', `/api/teach/${id}/finish`, { felt: 2 })).body; assert.equal(t.done, true); assert.ok(t.result.mastery.depth <= 2); assert.equal(w.ai.calls.length, 0); await w.close();
});
test('conversations are private, travel in an export, and outlive their book', async () => {
  const w = await start(), id = await w.talk(); await w.call('POST', `/api/teach/${id}/say`, { text: 'Plants make sugar from light and water and air.' }); const mine = w.getCookie(), out = (await w.call('GET', '/api/me/export')).body; assert.equal(out.brain.length, 1);
  await w.call('POST', '/api/profiles', { name: 'Bela', password: 'long enough' }); assert.equal((await w.call('GET', `/api/teach/${id}`)).status, 404); assert.equal((await w.call('POST', '/api/teach', { concept: w.c.id })).status, 404); w.setCookie(mine);
  await w.call('DELETE', `/api/documents/${w.id}`); const h = (await w.call('GET', `/api/teach/${id}`)).body; assert.equal(h.here, false); assert.equal((await w.call('POST', `/api/teach/${id}/say`, { text: 'Still here?' })).status, 404); assert.equal((await w.call('GET', '/api/teach')).body.open.length, 0);
  await w.call('DELETE', `/api/teach/${id}`); assert.equal((await w.call('POST', '/api/me/import', out)).body.bad, 0); assert.equal((await w.call('GET', `/api/teach/${id}`)).status, 200); await w.close();
});
