import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Router } from '../server/ai/router.ts';
import { buildApp } from '../server/app.ts';
import { EXTENSIONS } from '../shared/companion.ts';
import { Db, SCHEMA } from '../server/db.ts';
import { desktop } from '../server/desktop.ts';
import { Jobs } from '../server/jobs.ts';
import { Library } from '../server/library.ts';
import { SignIn } from '../server/oauth.ts';
import { Study } from '../server/study.ts';
import { FakeAi, FakeVoice } from './helpers.ts';

const port = 4799;
/** Plays the part of the window at the other end of the line. */
function fakeWindow() { const got: any[] = []; let hear = (_: any) => {}; const send = (data: any) => hear({ data }); return { got, send, port: { on: (_: 'message', f: any) => { hear = f; }, postMessage: (m: any) => { got.push(m); if (m.type === 'hello') queueMicrotask(() => send({ type: 'begin', home: '/home/x', secret: 'the-secret' })); if (m.type === 'folder') queueMicrotask(() => send({ type: 'answer', id: m.id, value: '/chosen' })); } } }; }

test('Windows app: only its own window is served, and a sign-in returning from the browser is passed on only if it was started here', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sq-desk-')); mkdirSync(path.join(dir, 'files')); mkdirSync(path.join(dir, 'web')); writeFileSync(path.join(dir, 'web', 'index.html'), 'the page');
  const cfg = path.join(dir, 's.json'); writeFileSync(cfg, JSON.stringify({ google: { clientId: 'g' }, microsoft: { clientId: 'm' } }));
  const w = fakeWindow(), desk = (await desktop(w.port))!, db = new Db(path.join(dir, 'a.db')), ai = new FakeAi(), router = new Router(db, randomBytes(32), ai.make), study = new Study(db, router), lib = new Library(db, path.join(dir, 'Q'), path.join(dir, 'files')), jobs = new Jobs(study, lib);
  assert.equal(desk.home, '/home/x');
  const app = await buildApp({ desktop: desk, voice: new FakeVoice(dir), db, router, study, jobs, lib, signIn: new SignIn(cfg), dataDir: dir, webDir: path.join(dir, 'web'), port });
  const host = `localhost:${port}`, call = (url: string, headers: any = {}, method: any = 'GET', payload?: any) => app.inject({ method, url, headers: { host, ...headers }, payload }), own = { 'x-suprasuta-window': 'the-secret', 'x-suprasuta': '1' };
  for (const h of [{}, { 'x-suprasuta-window': '' }, { 'x-suprasuta-window': 'wrong' }]) for (const u of ['/', '/api/session', '/assets/x.js']) { const r = await call(u, h); assert.equal(r.statusCode, 403); assert.equal(r.headers['x-suprasuta-app'], '1'); assert.doesNotMatch(r.body, /the page|profiles/); }
  assert.equal((await call('/', own)).body, 'the page'); assert.equal((await call('/api/session', own)).statusCode, 200);
  for (const [who, back] of [['google', '/oauth/callback'], ['microsoft', '/']]) {
    const url = new URL((await call(`/api/signin/${who}`, own, 'POST', {})).json().url), state = url.searchParams.get('state');
    assert.equal((await call(`${back}?code=x&state=invented`)).statusCode, 403); assert.equal(w.got.filter((m) => m.type === 'signin').length, 0);
    const r = await call(`${back}?code=x&state=${state}`); assert.equal(r.statusCode, 200); assert.match(r.body, /close this page/); assert.deepEqual(w.got.filter((m) => m.type === 'signin').map((m) => m.data), [`${back}?code=x&state=${state}`]); w.got.length = 0;
    assert.equal((await call(`/api/session?code=x&state=${state}`)).statusCode, 403);
  }
  await call('/api/profiles', own, 'POST', { name: 'Asha', password: 'long enough' }).then(async (r) => { const cookie = String(r.headers['set-cookie']).split(';')[0]; assert.equal((await call('/api/place/browse', { ...own, cookie }, 'POST', {})).json().path, '/chosen');
    // The browser extension is the one guest: with its code and its pass, and only at its few addresses.
    const from = { 'x-suprasuta': '1', origin: `chrome-extension://${EXTENSIONS[0]}` }; assert.equal((await call('/api/companion/code', from, 'POST', {})).statusCode, 403); const { code } = (await call('/api/companion/code', { ...own, cookie }, 'POST', {})).json(), pass = (await call('/api/companion/pair', from, 'POST', { code })).json().token, guest = { ...from, authorization: `Bearer ${pass}` };
    assert.equal((await call('/api/companion', guest)).json().name, 'Asha'); for (const u of ['/', '/api/session', '/api/settings', '/api/ai', '/api/companion/links']) assert.equal((await call(u, guest)).statusCode, 403, u); assert.equal((await call('/api/companion', from)).statusCode, 403, 'without the pass it is a stranger'); });
  await app.close(); db.close();
});
test('learning opened by a newer version is left alone, with a clear reason', () => {
  const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'sq-new-')), 'a.db'), d = new Db(f); d.raw.exec(`PRAGMA user_version=${SCHEMA + 1}`); d.close(); assert.ok(existsSync(f)); assert.throws(() => new Db(f), /newer version/);
});
test('the browser version has no window to talk to', async () => { assert.equal(await desktop(undefined), null); });
test('one learning folder, one copy of the app', () => {
  const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'sq-one-')), 'one-at-a-time.lock'), take = () => { const d = new DatabaseSync(f); try { d.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE'); return d; } catch { d.close(); return null; } };
  const a = take(); assert.ok(a); assert.equal(take(), null); a.close(); const b = take(); assert.ok(b, 'free again once the first has closed'); b.close();
});
