import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { english, RECORDED, recording, sentencesOf, SPOKEN } from '../shared/guidance.ts';
import path from 'node:path';
import { world } from './helpers.ts';
// @ts-expect-error: made by scripts/build-api.mjs
import { allowed } from '../api/online/relay.js';

test('the narrator speaks on this device; other languages use the voices of the device', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); const get = (b: object) => w.app.inject({ method: 'POST', url: '/api/speech', headers: { host: 'localhost:4780', 'x-suprasuta': '1', cookie: w.getCookie() }, payload: b });
  assert.equal((await w.call('GET', '/api/settings')).body.guideVoice, 'af_heart'); w.narrator.here = false; const none = await get({ voice: 'af_heart', text: 'My own words.' }); assert.equal(none.statusCode, 409); assert.match(none.body, /NEEDS_VOICE/); w.narrator.here = true;
  const a = await get({ voice: 'af_heart', text: 'My own words.' }); assert.equal(a.statusCode, 200); assert.equal(a.headers['content-type'], 'audio/wav'); await get({ voice: 'af_heart', text: 'My own words.' }); assert.equal(w.narrator.spoke.length, 1, 'made once'); assert.ok(readdirSync(path.join(w.dir, 'voice-cache')).some((f) => f.endsWith('.wav')));
  for (const b of [{ voice: 'x"/><audio src="http://a', text: 'a' }, { voice: 'af_heart', text: 'a'.repeat(601) }, { voice: 'af_nobody', text: 'a' }, { voice: 'af_heart', text: '' }, { voice: 'hi-IN-SwaraNeural', text: 'a' }, { voice: 'device:hi-IN:Kalpana', text: 'a' }]) assert.equal((await get(b)).statusCode, 400);
  const p = w.db.one('SELECT id FROM profiles')!.id, set = (k: string, v: string) => w.db.run('INSERT OR REPLACE INTO settings VALUES(?,?,?)', p, k, JSON.stringify(v)), now = async () => (await w.call('GET', '/api/settings')).body;
  assert.equal((await w.call('PUT', '/api/settings', { affirmations: ['I am calm.', 'मैं शांत हूँ।'], whisperVoice: 'device:hi-IN:Microsoft Kalpana - Hindi (India)' })).status, 200); assert.equal((await now()).whisperVoice, 'device:hi-IN:Microsoft Kalpana - Hindi (India)');
  for (const k of ['guideVoice', 'whisperVoice']) set(k, 'en-IN-NeerjaNeural'); assert.deepEqual([(await now()).guideVoice, (await now()).whisperVoice], ['af_heart', ''], 'an earlier English online voice becomes Heart'); set('whisperVoice', 'hi-IN-SwaraNeural'); assert.equal((await now()).whisperVoice, 'device:hi-IN:', 'another language keeps its language');
  assert.equal((await w.call('PUT', '/api/settings', { guideVoice: 'en-IN-NeerjaNeural' })).status, 400); assert.equal((await w.call('PUT', '/api/settings', { whisperVoice: 'device:hi-IN:<script>' })).status, 400); assert.equal((await w.call('PUT', '/api/settings', { affirmations: Array(31).fill('x') })).status, 400); await w.close();
});
test('every fixed sentence is recorded, in every voice that promises it', () => {
  for (const v of RECORDED) for (const t of SPOKEN) { const f = path.join(import.meta.dirname, '..', 'web', 'public', recording(t, v)!); assert.ok(existsSync(f) && statSync(f).size > 4000, f); } assert.ok(SPOKEN.every(english)); assert.equal(recording('something else', 'af_heart'), null); assert.equal(recording(SPOKEN[0], 'am_puck'), null); assert.deepEqual(sentencesOf('Five. Your shoulders are loosening. Is it quiet? Yes'), ['Five.', 'Your shoulders are loosening.', 'Is it quiet?', 'Yes']);
});
test('the website relay reaches the AI services and nothing else', () => {
  for (const u of ['https://api.groq.com/openai/v1/chat/completions', 'https://api.anthropic.com/v1/messages', 'https://api.cloudflare.com/client/v4/accounts/abc/ai/v1/chat/completions']) assert.equal(allowed(u), true, u);
  for (const u of ['http://api.groq.com/openai/v1/x', 'https://api.groq.com.evil.com/openai/v1', 'https://evil.com/?https://api.groq.com', 'https://a@api.groq.com/openai/v1/x', 'https://api.groq.com:444/openai/v1/x', 'http://127.0.0.1:11434/v1', 'https://169.254.169.254/', 'https://api.groq.com/other', 'https://api.groq.com/openai/v1/../../x', '', 'file:///etc/passwd']) assert.equal(allowed(u), false, u);
});
