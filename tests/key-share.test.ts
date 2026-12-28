import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Router } from '../server/ai/router.ts';
import { Db, newId, now } from '../server/db.ts';
import { KeyShare, makeCode, readCode } from '../server/key-share.ts';
import { bringKeys, cleanShared } from '../server/keys-local.ts';
import { loadMasterKey } from '../server/secrets.ts';
import { Sync } from '../server/sync.ts';
import { diskMemory, FolderStore } from '../server/sync-folder.ts';
import { world } from './helpers.ts';
const temp = (n: string) => mkdtempSync(path.join(os.tmpdir(), `sq-${n}-`)), SECRET = 'gsk_' + 'Zq7'.repeat(12), OTHER = 'AIza' + 'Xy9'.repeat(12);
function device(folder: string) { const dir = temp('kd'), db = new Db(path.join(dir, 'w.db')), router = new Router(db, randomBytes(32)), keys = new KeyShare(db, router), s = new Sync(db, new FolderStore(folder), diskMemory(path.join(dir, 'sync')), (f) => new Db(f).close(), () => keys.matchAll()); const plain = (p: string) => db.all('SELECT * FROM api_keys WHERE profile_id=? ORDER BY provider, label', p).map((r) => `${r.provider}:${router.keyOf(r)}:${r.enabled}`); return { db, router, keys, s, plain, dir }; }
const add = (d: ReturnType<typeof device>, p: string, provider: string, key: string) => { const id = d.router.addKey(p, { provider, label: 'k', key, model: 'm', allowPaid: false }); d.keys.match(p); return id; };
/** Everything in a folder, as raw bytes. */
const bytes = (d: string): Buffer => Buffer.concat(readdirSync(d, { withFileTypes: true }).map((f) => (f.isDirectory() ? bytes(path.join(d, f.name)) : readFileSync(path.join(d, f.name)))));

test('keys reach another device only with the code; the shared folder never holds a readable key or the code', async () => {
  const f = temp('kf'); mkdirSync(path.join(f, 'data')); const a = device(f), b = device(f), p = newId(); a.db.insert('profiles', { id: p, name: 'Asha', pass_hash: 'x', created_at: now() }); const groq = add(a, p, 'groq', SECRET); add(a, p, 'gemini', OTHER); await a.s.now();
  await b.s.now(); assert.deepEqual(b.keys.state(p), { on: false, open: false, there: 0 }); const code = a.keys.start(p); await a.s.now(); await b.s.now(); assert.deepEqual(b.keys.state(p), { on: true, open: false, there: 2 }); assert.deepEqual(b.plain(p), [], 'without the code nothing opens');
  const raw = bytes(f); for (const x of [SECRET, OTHER, code, code.replaceAll('-', '')]) { assert.ok(!raw.includes(x)); assert.ok(!raw.includes(Buffer.from(x).toString('base64').slice(0, 20))); }
  assert.equal(b.keys.join(p, makeCode()), null); assert.equal(b.keys.join(p, 'hello'), null); assert.deepEqual(b.plain(p), []); assert.equal(b.keys.join(p, ' ' + code.toLowerCase().replaceAll('-', ' ')), 2); assert.deepEqual(b.plain(p), a.plain(p)); assert.equal(b.db.one('SELECT last4 FROM api_keys WHERE id=?', groq)!.last4, a.db.one('SELECT last4 FROM api_keys WHERE id=?', groq)!.last4);
  add(b, p, 'mistral', 'mistralkey' + 'q'.repeat(20)); b.db.run('UPDATE api_keys SET enabled=0 WHERE id=?', groq); b.keys.match(p); await b.s.now(); await a.s.now(); await a.s.now(); assert.deepEqual(a.plain(p), b.plain(p)); assert.equal(a.plain(p).length, 3); assert.ok(a.plain(p).some((x) => x.startsWith('groq') && x.endsWith(':0')));
  a.db.run('DELETE FROM api_keys WHERE id=?', groq); a.keys.match(p); await a.s.now(); await b.s.now(); assert.equal(b.plain(p).length, 2, 'removed everywhere'); assert.ok(!b.plain(p).some((x) => x.startsWith('groq')));
  a.keys.stop(p); await a.s.now(); await b.s.now(); assert.equal(b.keys.state(p).on, false); assert.equal(b.plain(p).length, 2, 'keys already on a device stay there'); assert.equal(a.db.all('SELECT * FROM key_box').length + b.db.all('SELECT * FROM key_here').length, 0);
});
test('a new code shuts out devices that only know the old one, and harms nothing there; the same key typed twice is one key', async () => {
  const f = temp('kf'); mkdirSync(path.join(f, 'data')); const a = device(f), b = device(f), p = newId(); a.db.insert('profiles', { id: p, name: 'Asha', pass_hash: 'x', created_at: now() }); add(a, p, 'groq', SECRET); const one = a.keys.start(p); await a.s.now(); await b.s.now(); add(b, p, 'groq', SECRET); assert.equal(b.keys.join(p, one), 0); assert.equal(b.plain(p).length, 1);
  await b.s.now(); await a.s.now(); assert.equal(a.plain(p).length, 1); const two = a.keys.start(p); assert.notEqual(one, two); add(a, p, 'gemini', OTHER); await a.s.now(); await b.s.now(); assert.equal(b.keys.state(p).open, false); assert.equal(b.plain(p).length, 1); assert.equal(b.keys.code(p), null); assert.equal(b.keys.join(p, one), null); assert.equal(b.keys.join(p, two), 1); assert.equal(b.plain(p).length, 2);
});
test('codes are long, random and forgiving to type', () => { const s = new Set(Array.from({ length: 500 }, makeCode)); assert.equal(s.size, 500); for (const c of s) { assert.match(c, /^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/); assert.equal(readCode(c), c.replaceAll('-', '')); } assert.equal(readCode('oi l0-0000 0000 0000 0000 0000'), '0110' + '0'.repeat(20)); assert.equal(readCode('U'.repeat(24)), null); });
test('the code is shown only for the right password, and no address ever returns a key', async () => {
  const w = await world(); await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' }); await w.call('POST', '/api/ai/keys', { provider: 'groq', key: SECRET, model: 'openai/gpt-oss-120b', label: 'x', allowPaid: false }); assert.equal((await w.call('POST', '/api/ai/share/start', { password: 'wrong' })).status, 400); const c = (await w.call('POST', '/api/ai/share/start', { password: 'long enough' })).body.code; assert.ok(readCode(c)); assert.equal((await w.call('POST', '/api/ai/share/code', { password: 'nope' })).status, 400); assert.equal((await w.call('POST', '/api/ai/share/code', { password: 'long enough' })).body.code, c);
  for (const u of ['/api/ai', '/api/ai/share', '/api/settings', '/api/session', '/api/me/export']) { const t = JSON.stringify((await w.call('GET', u)).body); assert.ok(!t.includes(SECRET) && !t.includes(c), u); assert.ok(!/"blob"|key_box|key_here/.test(t), u); }
  for (let i = 0; i < 5; i++) await w.call('POST', '/api/ai/share/code', { password: 'nope' }); assert.equal((await w.call('POST', '/api/ai/share/code', { password: 'long enough' })).status, 429, 'guessing is slowed down'); await w.close();
});
test('keys follow this computer to another folder, and old copies in the shared folder lose theirs', () => {
  const all = temp('works'), one = path.join(all, 'one'), two = path.join(all, 'two'); for (const d of [one, two]) mkdirSync(d); const p = newId(), A = new Db(path.join(one, 'questionnaire.db')), ra = new Router(A, loadMasterKey(one)); A.insert('profiles', { id: p, name: 'Asha', pass_hash: 'x', created_at: now() }); ra.addKey(p, { provider: 'groq', label: '', key: SECRET, model: 'm', allowPaid: false }); ra.addKey(p, { provider: 'gemini', label: '', key: OTHER, model: 'm', allowPaid: false });
  const B = new Db(path.join(two, 'questionnaire.db')), rb = new Router(B, loadMasterKey(two)); B.insert('profiles', { id: p, name: 'Asha', pass_hash: 'x', created_at: now() }); rb.addKey(p, { provider: 'groq', label: 'typed again', key: SECRET, model: 'm', allowPaid: false }); assert.equal(bringKeys(B, rb, two), 1, 'the one that was typed again is not doubled'); assert.deepEqual(B.all('SELECT * FROM api_keys').map((r) => rb.keyOf(r)).sort(), [OTHER, SECRET].sort()); assert.equal(bringKeys(B, rb, two), 0); B.run('DELETE FROM api_keys'); assert.equal(bringKeys(B, rb, two), 0, 'a key removed on purpose does not return');
  const shared = temp('sh'), backs = path.join(shared, 'backups'); mkdirSync(backs); A.raw.exec(`VACUUM INTO '${path.join(backs, 'before-update-from-v7.db')}'`); const LOCK = process.platform === 'win32' ? 'master.dpapi' : 'master.key'; writeFileSync(path.join(shared, LOCK), readFileSync(path.join(one, LOCK))); const blob = A.one('SELECT blob FROM api_keys')!.blob; assert.ok(bytes(shared).includes(blob)); assert.equal(cleanShared(shared, two), 1); assert.ok(!bytes(shared).includes(blob)); assert.ok(!existsSync(path.join(shared, LOCK))); const k = new Db(path.join(backs, 'before-update-from-v7.db')); assert.equal(k.all('SELECT * FROM profiles').length, 1, 'the learning in the backup stays'); k.close(); A.close(); B.close();
});
