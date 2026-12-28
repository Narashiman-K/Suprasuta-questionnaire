import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { world } from './helpers.ts';

test('own sounds: added, played in parts, removed, and no way to any other file', async () => {
  const w = await world(); writeFileSync(path.join(w.dir, 'secret.mp3'), 'private');
  const raw = (url: string, headers: any = {}) => w.app.inject({ method: 'GET', url, headers: { host: 'localhost:4780', cookie: w.getCookie(), ...headers } });
  const add = (name: string, data: Buffer) => { const b = 'q9'; return w.call('POST', '/api/sounds', Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: audio/mpeg\r\n\r\n`), data, Buffer.from(`\r\n--${b}--\r\n`)]), { 'content-type': `multipart/form-data; boundary=${b}` }); };
  assert.equal((await w.call('GET', '/api/sounds')).status, 401); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' });
  assert.deepEqual((await w.call('GET', '/api/sounds')).body, []);
  assert.equal((await add('7 Chakras.mp3', Buffer.from('0123456789'))).body.name, '7 Chakras.mp3'); assert.equal((await add('7 Chakras.mp3', Buffer.from('x'))).body.name, '7 Chakras 2.mp3');
  assert.equal((await add('program.exe', Buffer.from('x'))).status, 400); assert.equal((await add('empty.mp3', Buffer.alloc(0))).status, 400);
  await add('..\\..\\up.mp3', Buffer.from('x')); await add('../../up.mp3', Buffer.from('x')); assert.ok(!existsSync(path.join(w.dir, '..', 'up.mp3')) && !existsSync(path.join(w.dir, 'up.mp3'))); assert.ok(readdirSync(path.join(w.dir, 'sounds')).every((f) => f.endsWith('.mp3')));
  const url = '/api/sounds/' + encodeURIComponent('7 Chakras.mp3'), all = await raw(url); assert.equal(all.body, '0123456789'); assert.equal(all.headers['content-type'], 'audio/mpeg');
  const part = await raw(url, { range: 'bytes=3-5' }); assert.equal(part.statusCode, 206); assert.equal(part.body, '345'); assert.equal(part.headers['content-range'], 'bytes 3-5/10'); assert.equal((await raw(url, { range: 'bytes=8-' })).body, '89'); assert.equal((await raw(url, { range: 'bytes=99-' })).statusCode, 416);
  for (const bad of ['..%2Fsecret.mp3', '%2e%2e%2fsecret.mp3', '..%5Csecret.mp3']) { assert.equal((await raw('/api/sounds/' + bad)).statusCode, 404); assert.equal((await w.call('DELETE', '/api/sounds/' + bad)).status, 404); } assert.ok(existsSync(path.join(w.dir, 'secret.mp3')));
  assert.equal((await w.call('DELETE', url)).status, 200); assert.ok(!(await w.call('GET', '/api/sounds')).body.includes('7 Chakras.mp3')); await w.close();
});
