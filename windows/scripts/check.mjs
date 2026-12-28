// Tries the packed app as a person would, on throw-away data.   node scripts/check.mjs <the app's exe> [folder for pictures]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const exe = path.resolve(process.argv[2]), shots = process.argv[3], extra = process.platform === 'linux' ? ['--no-sandbox'] : [], root = path.resolve(import.meta.dirname, '../..');
const t = mkdtempSync(path.join(os.tmpdir(), 'sq-app-')), user = path.join(t, 'user'), home = path.join(t, 'My learning'), port = 4796, url = `http://localhost:${port}`, wait = (ms) => new Promise((r) => setTimeout(r, ms)), step = (m) => console.log('ok  ' + m);
mkdirSync(user); writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ port, told: true, aside: true, bounds: { x: -6000, y: 0, width: 1280, height: 860 } })); if (shots) mkdirSync(shots, { recursive: true });
let child, p, b; const errors = [];
async function launch() {
  const at = Date.now(); child = spawn(exe, [`--user-data-dir=${user}`, '--remote-debugging-port=9333', ...extra], { stdio: 'ignore', env: { ...process.env, SQ_WORK: path.join(t, 'work') } }); child.done = new Promise((r) => child.once('exit', r));
  for (let i = 0; ; i++) { try { b = await chromium.connectOverCDP('http://127.0.0.1:9333'); if (b.contexts()[0]?.pages()[0]) break; } catch { /* not up yet */ } if (i > 120) throw new Error('The app did not open'); await wait(250); }
  p = b.contexts()[0].pages()[0]; p.on('pageerror', (e) => errors.push(e.message)); return Date.now() - at;
}
const shot = async (n) => { await wait(400); if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); }, btn = (n) => p.getByRole('button', { name: n }), alive = () => fetch(url + '/api/session').then((r) => r.status).catch(() => 0);
const close = async () => { await p.evaluate(() => setTimeout(() => window.close(), 50)).catch(() => {}); };
try {
  await launch(); await p.getByRole('heading', { name: 'Where should your learning be kept?' }).waitFor(); await shot('1-welcome'); step('first start asks where learning is kept');
  assert.equal(await btn('Begin').isEnabled(), true); await p.getByText('I already use it in the browser').click(); assert.equal(await btn('Begin').isEnabled(), false); step('cannot carry on without choosing the old folder');
  assert.match(await p.evaluate(() => window.welcome.begin({ home: 'relative' })), /choose a folder/i); if (process.platform === 'win32') assert.match(await p.evaluate((d) => window.welcome.begin({ home: d }), path.join(process.env.ProgramFiles, 'x')), /for programs/);
  await p.evaluate((h) => window.welcome.begin({ home: h, startup: false, background: true }), home); await p.getByRole('heading', { name: 'Before you begin' }).waitFor({ timeout: 40_000 }); await shot('1b-agreement'); await p.getByRole('checkbox').check(); await btn('Continue').click(); await p.getByRole('textbox', { name: /name/i }).first().waitFor({ timeout: 40_000 }); { const k = JSON.parse(readFileSync(path.join(user, 'settings.json'), 'utf8')); assert.ok(k.agreed?.terms && k.agreed.at); } step('the disclaimer comes first, and the agreement is kept by the app'); await shot('2-first'); assert.ok(existsSync(path.join(home, 'data', 'questionnaire.db'))); step('server started, learning made in the chosen folder');
  const r = await fetch(url + '/'), txt = await r.text(); assert.equal(r.status, 403); assert.match(txt, /open as a Windows app/); assert.equal((await fetch(url + '/api/session')).status, 403); assert.equal((await fetch(url + '/oauth/callback?state=made-up&code=x')).status, 403); step('other programs and browsers are refused');
  const made = await p.evaluate(async () => { const r = await fetch('/api/profiles', { method: 'POST', headers: { 'content-type': 'application/json', 'x-suprasuta': '1' }, body: JSON.stringify({ name: 'Asha', password: 'long enough' }) }); return r.status; }); assert.equal(made, 200); await p.reload(); await p.getByText('Hello, Asha').waitFor(); await shot('3-home'); step('profile made (its key protected by Windows)');
  const pdf = readFileSync(path.join(root, 'tests', 'fixture.pdf')).toString('base64');
  const doc = await p.evaluate(async (b64) => { const f = new FormData(), h = { 'x-suprasuta': '1' }; f.append('file', new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]), 'fixture.pdf'); const r = await fetch('/api/documents?mode=builtin', { method: 'POST', headers: h, body: f }), j = await r.json(); for (let i = 0; i < 120; i++) { const d = (await (await fetch('/api/documents')).json())[0]; if (d && ['ready', 'failed'].includes(d.status)) return { s: d.status, id: d.id, t: d.title, pages: d.pages, e: d.error }; await new Promise((r) => setTimeout(r, 250)); } return { s: r.status, j }; }, pdf); console.log('    ', JSON.stringify(doc)); assert.equal(doc.s, 'ready'); step('a PDF was read');
  assert.ok(existsSync(path.join(home, 'QnA-Built-by-apps')));
  { const say = await p.evaluate(async () => { const r = await fetch('/api/speech', { method: 'POST', headers: { 'content-type': 'application/json', 'x-suprasuta': '1' }, body: JSON.stringify({ voice: 'en-IN-NeerjaNeural', text: 'Breathe in, and breathe out.', slower: 20 }) }); return { status: r.status, bytes: (await r.arrayBuffer()).byteLength }; }); console.log('    ', JSON.stringify(say)); assert.ok(say.status === 200 && say.bytes > 5000); step('the natural voice speaks'); }
  await p.goto(url + '/#settings'); await p.getByRole('heading', { name: 'This Windows app' }).waitFor(); await p.getByRole('heading', { name: 'This Windows app' }).scrollIntoViewIfNeeded(); await shot('4-settings'); assert.ok(await p.getByText(home).count()); step('settings of the Windows app');
  await p.goto(url + '/#brain/puzzles'); await btn(/^Start Maze/).click(); await p.getByRole('heading', { name: 'Maze' }).waitFor(); await shot('5-puzzle'); await btn('Leave').click(); step('a puzzle opens');
  if (process.env.SPEECH_MODELS) {
    cpSync(process.env.SPEECH_MODELS, path.join(home, 'data', 'speech'), { recursive: true }); const wav = readFileSync(process.env.SPEECH).toString('base64');
    const said = await p.evaluate(async ({ wav, id }) => { const h = { 'x-suprasuta': '1' }, get = async (u) => (await fetch('/api' + u)).json(); let qs = []; for (let i = 0; i < 120 && !qs.length; i++) { qs = await get(`/questions?doc=${id}`); await new Promise((r) => setTimeout(r, 500)); }
      const ready = (await get('/voice')).models.find((m) => m.state === 'ready'); await fetch('/api/settings', { method: 'PUT', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ voice: ready?.id }) });
      const r = await fetch(`/api/questions/${qs[0].id}/hear`, { method: 'POST', headers: { ...h, 'content-type': 'audio/wav' }, body: Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)) }); return { model: ready?.id, status: r.status, ...(await r.json()) }; }, { wav, id: doc.id });
    console.log('    ', JSON.stringify(said).slice(0, 400)); assert.equal(said.status, 200); assert.ok(said.text.length > 20); step('speech was turned into words on this computer');
  }
  if (process.env.TOAST) { // only an installed app has the Start menu entry that Windows needs for its notifications
    const made = await p.evaluate(async () => { const r = await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json', 'x-suprasuta': '1' }, body: JSON.stringify({ title: 'Test reminder from the check', remindAt: new Date(Date.now() - 1000).toISOString() }) }); return r.status + ' ' + (await r.text()); }); if (!made.startsWith('200')) console.log('    ', made); await wait(13_000);
    const seen = execFileSync('powershell.exe', ['-NoProfile', '-Command', "[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]; [Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('" + process.env.TOAST + "') | ForEach-Object { $_.Content.InnerText }; [Windows.UI.Notifications.ToastNotificationManager]::History.Clear('" + process.env.TOAST + "')"], { encoding: 'utf8' }); assert.match(seen, /Test reminder from the check/); step('the reminder came as a Windows notification');
  }
  await close(); await wait(1200); assert.equal(await alive(), 403); step('closing the window keeps it running, so reminders arrive');
  await b.close().catch(() => {}); const second = spawn(exe, [`--user-data-dir=${user}`, ...extra], { stdio: 'ignore' }); await new Promise((r) => second.once('exit', r)); step('opening it again uses the running copy');
  b = await chromium.connectOverCDP('http://127.0.0.1:9333'); p = b.contexts()[0].pages()[0]; await p.evaluate(() => window.desktop.set({ background: false })); await close(); await Promise.race([child.done, wait(12_000).then(() => { throw new Error('It did not close'); })]); assert.equal(await alive(), 0); step('with that turned off, closing the window closes everything');
  const ms = await launch(); await p.getByText('Hello, Asha').waitFor({ timeout: 40_000 }); step(`opened again after ${ms} ms, still signed in, nothing asked`); await close(); await Promise.race([child.done, wait(12_000)]);
  assert.deepEqual(errors, []); console.log('\nThe Windows app passed every check.');
} catch (e) { console.error(e); if (p) await p.screenshot({ path: path.join(shots ?? t, 'failed.png') }).catch(() => {}); try { console.error(readFileSync(path.join(user, 'app.log'), 'utf8').slice(-3000)); } catch { /* none */ } process.exitCode = 1; child?.kill(); }
finally { await b?.close().catch(() => {}); await wait(1500); if (!process.exitCode) rmSync(t, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); }
