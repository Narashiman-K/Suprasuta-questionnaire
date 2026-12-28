import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { world } from './helpers.ts';
// @ts-expect-error: made by scripts/build-api.mjs
import { allowed } from '../api/online/relay.js';

test('natural voices only, each sentence asked for once, and plain words when they are out of reach', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); const get = (b: object) => w.app.inject({ method: 'POST', url: '/api/speech', headers: { host: 'localhost:4780', 'x-suprasuta': '1', cookie: w.getCookie() }, payload: b });
  const l = (await w.call('GET', '/api/speech/voices')).body, ids = (l.voices ?? l).map((v: any) => v.id); assert.deepEqual(ids.sort(), ['en-IN-NeerjaNeural', 'en-IN-PrabhatNeural', 'hi-IN-SwaraNeural']);
  const a = await get({ voice: 'en-IN-NeerjaNeural', text: 'I am calm.', slower: 20 }); assert.equal(a.statusCode, 200); assert.ok(a.rawPayload.length > 1000); await get({ voice: 'en-IN-NeerjaNeural', text: 'I am calm.', slower: 20 }); assert.equal(w.speaker.said.length, 1); assert.ok(readdirSync(path.join(w.dir, 'voice-cache')).length >= 1);
  for (const b of [{ voice: 'x"/><audio src="http://a', text: 'a', slower: 20 }, { voice: 'en-IN-NeerjaNeural', text: 'a'.repeat(601), slower: 20 }, { voice: 'en-IN-NeerjaNeural', text: '', slower: 20 }]) assert.equal((await get(b)).statusCode, 400);
  w.speaker.down = true; const no = await get({ voice: 'en-IN-NeerjaNeural', text: 'New words', slower: 20 }); assert.ok(no.statusCode >= 400); assert.match(no.body, /could not be reached/);
  const s = await w.call('PUT', '/api/settings', { affirmations: ['I am calm.', 'मैं शांत हूँ।'], whisperVoice: 'hi-IN-SwaraNeural' }); assert.equal(s.status, 200); assert.deepEqual((await w.call('GET', '/api/settings')).body.affirmations, ['I am calm.', 'मैं शांत हूँ।']); assert.equal((await w.call('PUT', '/api/settings', { affirmations: Array(31).fill('x') })).status, 400); await w.close();
});
test('the website relay reaches the AI services and nothing else', () => {
  for (const u of ['https://api.groq.com/openai/v1/chat/completions', 'https://api.anthropic.com/v1/messages', 'https://api.cloudflare.com/client/v4/accounts/abc/ai/v1/chat/completions']) assert.equal(allowed(u), true, u);
  for (const u of ['http://api.groq.com/openai/v1/x', 'https://api.groq.com.evil.com/openai/v1', 'https://evil.com/?https://api.groq.com', 'https://a@api.groq.com/openai/v1/x', 'https://api.groq.com:444/openai/v1/x', 'http://127.0.0.1:11434/v1', 'https://169.254.169.254/', 'https://api.groq.com/other', 'https://api.groq.com/openai/v1/../../x', '', 'file:///etc/passwd']) assert.equal(allowed(u), false, u);
});
