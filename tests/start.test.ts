import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Db, newId, now } from '../server/db.ts';
import { hashPassword } from '../server/secrets.ts';

// Starts the real server, twice, on one learning folder, as two computers sharing a OneDrive folder would.
const running: ChildProcess[] = []; after(() => { for (const c of running) c.kill('SIGKILL'); });
const temp = (n: string) => mkdtempSync(path.join(os.tmpdir(), `sq-${n}-`));
async function start(data: string, work: string, port: number) {
  const c = spawn(process.execPath, [path.join(import.meta.dirname, '..', 'server', 'main.ts')], { env: { ...process.env, SQ_DATA: data, SQ_WORK: work, SQ_PORT: String(port), SQ_NO_OPEN: '1', SQ_NO_NOTICE: '1', SQ_SYNC_MS: '300', SQ_NO_OLLAMA: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }); running.push(c); let out = ''; for (const s of [c.stdout!, c.stderr!]) s.on('data', (d) => { out += d; });
  for (let i = 0; i < 400; i++) { if (out.includes('is running at')) break; if (c.exitCode !== null) { await new Promise((r) => setTimeout(r, 300)); break; } await new Promise((r) => setTimeout(r, 100)); } let cookie = '';
  const call = async (url: string, body?: unknown, method = body ? 'POST' : 'GET') => { const r = await fetch(`http://localhost:${port}/api${url}`, { method, headers: { 'x-suprasuta': '1', cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const k = r.headers.get('set-cookie'); if (k) cookie = k.split(';')[0]; return { status: r.status, body: await r.json() as any }; };
  return { c, call, out: () => out };
}
const wait = async (f: () => Promise<boolean>) => { for (let i = 0; i < 200; i++) { if (await f()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };

test('learning from version 1.8 opens as it was, and two computers can use its folder at once', async () => {
  const live = temp('live'), data = temp('old'), old = new Db(path.join(live, 'questionnaire.db')), p = newId(); old.insert('profiles', { id: p, name: 'Asha', pass_hash: await hashPassword('correct horse'), created_at: now() }); old.insert('tasks', { id: newId(), profile_id: p, title: 'From before', at: now() }); old.insert('api_keys', { id: 'k', profile_id: p, provider: 'groq', label: '', blob: 'OLDKEYBLOB', last4: '1234', model: 'm', created_at: now() }); for (const x of ['', '-wal']) copyFileSync(path.join(live, `questionnaire.db${x}`), path.join(data, `questionnaire.db${x}`)); old.close(); // as after a power cut: the newest rows are still in the -wal file
  const w1 = temp('w1'), a = await start(data, w1, 4796); assert.match(a.out(), /is running at/, a.out()); assert.equal((await a.call('/login', { name: 'Asha', password: 'correct horse' })).status, 200); assert.equal((await a.call('/keys')).body.keys?.length ?? 1, 1);
  assert.ok(readdirSync(path.join(data, 'backups')).some((f) => f.startsWith('before-sharing-'))); assert.ok(!readFileSync(path.join(data, 'questionnaire.db')).includes('OLDKEYBLOB')); { const w = new DatabaseSync(path.join(w1, 'questionnaire.db'), { readOnly: true }); assert.equal(w.prepare('SELECT count(*) n FROM api_keys').get()!.n, 1, 'the AI key is still there on this computer'); w.close(); }
  const b = await start(data, temp('w2'), 4797); assert.match(b.out(), /is running at/, b.out()); assert.equal((await b.call('/login', { name: 'Asha', password: 'correct horse' })).status, 200, 'the same profile and password');
  const list = async (x: typeof a) => JSON.stringify((await x.call('/tasks')).body); assert.match(await list(b), /From before/); assert.equal((await b.call('/tasks', { title: 'Added on the second' })).status, 200); assert.equal((await a.call('/tasks', { title: 'Added on the first' })).status, 200);
  assert.ok(await wait(async () => /Added on the second/.test(await list(a)) && /Added on the first/.test(await list(b))), 'each sees what the other added'); const s = (await a.call('/sync')).body; assert.equal(s.on, true); assert.equal(s.problem, null);
  const again = await start(data, w1, 4798); assert.match(again.out(), /already open in another copy/); assert.ok(existsSync(path.join(data, 'questionnaire.db')));
});
