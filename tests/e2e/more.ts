// Every puzzle played, then habits, progress, reports and files, in a real browser. Run: npm run test:e2e:more
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { chromium, type Page } from 'playwright';
import { Router } from '../../server/ai/router.ts';
import { buildApp } from '../../server/app.ts';
import { Db } from '../../server/db.ts';
import { Jobs } from '../../server/jobs.ts';
import { SignIn } from '../../server/oauth.ts';
import { Library } from '../../server/library.ts';
import { Study } from '../../server/study.ts';
import { LocalWhisper } from '../../server/voice.ts';
import { CATALOGUE } from '../../shared/catalogue.ts';
import { GAMES } from '../../web/src/games.ts';
import { QUIZ } from '../../web/src/quizzes.ts';
import { FakeAi, FakeNarrator, FakeVoice } from '../helpers.ts';

const dir = mkdtempSync(path.join(os.tmpdir(), 'sq-e2e-')), port = 4793, ai = new FakeAi(), master = randomBytes(32), root = path.resolve(import.meta.dirname, '../..'), shots = process.env.SHOTS;
mkdirSync(path.join(dir, 'files')); if (shots) mkdirSync(shots, { recursive: true });
const narrator = new FakeNarrator(path.join(dir, 'speech'));
async function start() {
  const db = new Db(path.join(dir, 'e.db')), router = new Router(db, master, ai.make), study = new Study(db, router), lib = new Library(db, path.join(dir, 'QnA'), path.join(dir, 'files')), jobs = new Jobs(study, lib);
  const app = await buildApp({ narrator, voice: process.env.SPEECH ? new LocalWhisper(process.env.SPEECH_MODELS!) : new FakeVoice(path.join(dir, 'speech')), db, router, study, jobs, lib, signIn: new SignIn('/none'), dataDir: dir, webDir: path.join(root, 'web/dist'), port });
  await app.listen({ port, host: '127.0.0.1' }); jobs.start(); lib.start(); return { db, async stop() { await app.close(); await jobs.stop(); lib.stop(); db.close(); } };
}
let s = await start();
const MIC = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', ...(process.env.SPEECH ? [`--use-file-for-fake-audio-capture=${process.env.SPEECH}%noloop`] : [])];
const b = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge', args: MIC } : { executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', ...MIC] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }), p = (await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('ask-again')) localStorage.setItem('sq-agreement', JSON.stringify({ terms: '2026-12-30', at: '2026-12-29T10:00:00.000Z' })); } catch { /* a blank page */ } }), await ctx.newPage()), errors: string[] = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/401|400|503/.test(m.text())) errors.push(m.text()); });
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'), problems: string[] = [];
async function look(name: string, page: Page = p) {
  await page.waitForTimeout(500);
  await page.evaluate(axe);
  const v = await page.evaluate(async () => (await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((x: any) => `${x.id}: ${x.nodes.slice(0, 3).map((n: any) => n.html.slice(0, 110) + ' | ' + (n.any[0]?.message ?? '').slice(0, 140)).join(' || ')}`));
  for (const x of v) problems.push(`${name}: ${x}`);
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) problems.push(`${name}: scrolls sideways`);
  if (shots) await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true });
}
const step = (m: string) => console.log('ok  ' + m), url = `http://localhost:${port}/`, btn = (n: string | RegExp) => p.getByRole('button', { name: n });
// Earlier steps (such as the examination) may still be having questions written in the background.
const open = () => s.db.one("SELECT count(*) n FROM jobs WHERE state NOT IN ('done','cancelled')")!.n as number;
const quiet = async () => { console.log(`    (${open()} background tasks still open)`); while (open()) await p.waitForTimeout(200); };
try {
  await p.goto(url); await look('1-signin');
  await p.getByLabel('Profile name').fill('Asha'); await p.getByLabel('Password').fill('long enough'); await btn('Create profile').last().click(); await p.getByRole('button', { name: 'Skip, show me everything' }).click(); await p.getByText('Hello, Asha').waitFor(); step('profile created');
  const tab = (n: string) => p.getByRole('tab', { name: n, exact: true }).click();
  // every puzzle, on a small phone
  await p.setViewportSize({ width: 360, height: 740 }); const start = Date.now(), only = process.env.ONLY?.split(','); let n = 0;
  for (const c of CATALOGUE) {
    if (only && !only.includes(c.id)) continue; if (process.env.SKIP) break; await p.goto(url + '#home'); await p.getByText('Hello, Asha').waitFor(); await p.goto(url + '#brain/puzzles'); await p.getByRole('button', { name: 'Start ' + c.name, exact: true }).click(); await p.getByRole('heading', { name: c.name, level: 1 }).waitFor(); const begin = p.getByRole('button', { name: 'Begin', exact: true }), over = () => p.getByText('How it went').isVisible(); if (await begin.isVisible()) await begin.click();
    if (['mirror', 'look', 'hanoi', 'code', 'sudoku'].includes(c.id)) { await look('p-' + c.id); n++; continue; } // played to the end in run.ts
    if (GAMES[c.id]) { await btn('Show me').waitFor({ timeout: 15_000 }); await look('p-' + c.id); await btn('Show me').click(); await p.getByText('This is one way to do it.').waitFor(); await btn(/^(Next|Finish)$/).waitFor(); if (shots) await p.screenshot({ path: path.join(shots, 'q-' + c.id + '.png') }); n++; continue; }
    if (c.id === 'reflex') { for (let i = 0; i < 5; i++) { await btn('Tap now').click({ timeout: 6000 }); await btn(/Tap to go on/).click(); } } else if (c.id === 'seconds') { for (let i = 0; i < 3; i++) { await btn('Start').click(); await btn('Stop').click(); await btn(/Go on/).click(); } }
    else for (let i = 0; i < 40 && !(await over()); i++) { const opt = p.locator('form .feel button, form .picks button, section .feel button, section .picks button').first(), sm = btn('Show me'); await opt.or(sm).or(p.getByText('How it went')).first().waitFor({ timeout: 30_000 }); if (await over()) break; if (!i) await look('p-' + c.id); if (await sm.isVisible()) await sm.click(); else await opt.click(); const nx = btn(/^(Next|Finish)$/); if (QUIZ[c.id] || ['maths', 'sequence', 'logic', 'anagram'].includes(c.id)) await nx.click(); else await p.waitForTimeout(540); }
    await p.getByText('How it went').waitFor(); n++;
  }
  step(`${n} puzzles opened and played in ${Math.round((Date.now() - start) / 1000)} seconds`); await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(url + '#home'); await p.goto(url + '#brain/puzzles'); await p.getByText('Five for today').waitFor(); await look('h0-puzzles'); await p.getByLabel('Search puzzles').fill('clock'); await btn('Start Clock in the mirror').waitFor(); assert.equal(await btn('Start Maze').count(), 0);
  // habits
  await p.goto(url + '#habits'); await btn('Start a habit').last().click(); await p.getByLabel('I am becoming').fill('a person who reads'); await p.getByLabel('The habit', { exact: true }).fill('Read'); await look('h1-wizard'); await btn('Next').click(); await p.getByLabel(/When will you/).fill('After I pour my tea'); await btn('Next').click(); assert.equal(await btn('Next').isEnabled(), false); await p.getByLabel(/two-minute version/).fill('read one page'); await btn('Next').click(); await btn('Next').click(); await btn('Sun').click(); await look('h2-wizard'); await btn('Begin this habit').click();
  const card = p.getByRole('region', { name: 'Habit: Read' }); await card.waitFor(); await card.getByText('After I pour my tea, I will read one page.').waitFor(); await card.getByRole('button', { name: 'Done today' }).click(); await card.getByRole('button', { name: 'Undo today' }).waitFor(); const id = s.db.one('SELECT id FROM habits')!.id, day = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }; s.db.run('UPDATE habits SET start=? WHERE id=?', day(70), id); for (let i = 1; i < 70; i++) if (i % 4 && i !== 1) s.db.run('INSERT OR IGNORE INTO habit_log VALUES(?,?)', id, day(i)); await p.reload(); await card.getByText('of planned days').waitFor(); await card.getByRole('button', { name: 'Change it' }).click(); await card.getByLabel(/two minutes or less/).fill('read two pages'); await card.getByRole('button', { name: 'Save changes' }).click(); await card.getByText('to “read two pages”').waitFor(); await look('h3-habit'); step('habit made with the guide, ticked, and changed with its history kept');
  await tab('What has changed'); await p.getByLabel('What changed?').fill('I walk to work'); await p.getByLabel('Before').fill('By car'); await p.getByLabel('Now (').fill('Four days on foot'); await btn('Add it').click(); await p.getByText('Four days on foot').waitFor(); await p.getByText('Read: done 10 times').waitFor(); await look('h4-life'); step('life change written, beside what the app noticed');
  // progress
  for (let i = 1; i < 60; i++) for (const [k, l] of [['maze', Math.ceil(i / 8)], ['words', 2]] as const) if (i % 2) s.db.insert('drills', { id: `x${k}${i}`, profile_id: s.db.one('SELECT id FROM profiles')!.id, kind: k, score: 60 + (i % 5) * 8, detail: JSON.stringify({ level: 9 - l }), at: new Date(Date.now() - i * 86_400_000).toISOString() });
  await p.goto(url + '#progress'); await p.getByRole('heading', { name: 'What you know' }).waitFor(); await look('h5-overview'); await btn('Look closer at Puzzles').click(); await p.getByText('One by one').waitFor(); await p.getByRole('cell', { name: 'Maze' }).waitFor(); await look('h6-area'); await tab('Compare'); await p.getByText('Side by side').waitFor(); await look('h7-compare'); await tab('Report'); await p.getByRole('heading', { name: 'Progress report' }).waitFor(); await look('h8-report'); await btn('Save to my folder').click(); await p.getByText('Saved in your profile folder').waitFor(); step('overview, comparison and saved report');
  await tab('Records'); await btn(/^Puzzles and exercises/).click(); const before = s.db.one('SELECT count(*) n FROM drills')!.n; await look('h9-records'); await btn('Remove').first().click(); await look('h9-ask'); await btn(/^Yes$/).click(); await p.waitForTimeout(500); assert.equal(s.db.one('SELECT count(*) n FROM drills')!.n, before - 1); step('a record found and removed');
  await tab('Files'); await p.getByRole('button', { name: 'Reports' }).waitFor(); await look('h10-files'); await p.getByLabel('Upload files').setInputFiles({ name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('my plan') }); await btn('plan.txt').first().click(); await p.getByLabel('Contents').fill('my better plan'); await btn('Save').click(); await p.getByText('Saved.').waitFor(); await btn('Close').click(); await btn('Rename').first().click(); await p.getByRole('textbox', { name: 'New name' }).fill('renamed'); await look('h10-rename'); await p.locator('dialog').getByRole('button', { name: 'Save' }).click(); await btn('renamed.txt').first().waitFor(); const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('link', { name: 'Download renamed.txt' }).click()]); assert.equal(readFileSync(await dl.path(), 'utf8'), 'my better plan'); await btn('Delete').first().click(); await btn(/Removed/).waitFor(); await btn('Your folder').click(); await btn(/Records/).click(); await btn('Daily totals.csv').first().click(); await p.getByText('The app keeps this file up to date').waitFor(); await look('h11-csv'); step('file uploaded, edited, renamed, downloaded and removed');
  await btn('Close').click(); const [ex] = await Promise.all([p.waitForEvent('download'), p.getByRole('link', { name: 'Download an export' }).click()]); s.db.run('DELETE FROM changes'); await p.getByLabel('Export file').setInputFiles(await ex.path().then((f) => ({ name: 'e.json', mimeType: 'application/json', buffer: readFileSync(f) }))); await p.getByText('1 record added').waitFor(); step('export brought back what was missing');
  await p.emulateMedia({ colorScheme: 'dark' }); for (const h of ['habits', 'progress', 'brain/puzzles']) { await p.goto(url + '#' + h); await p.waitForTimeout(500); await look('d-' + h.replace('/', '-')); }
  await p.emulateMedia({ colorScheme: 'light' }); await p.setViewportSize({ width: 360, height: 740 }); for (const h of ['habits', 'habits/new', 'habits/life', 'habits/how', 'progress', 'progress/area=puzzle', 'progress/area=habit', 'progress/compare', 'progress/report', 'progress/records', 'progress/files', 'brain/puzzles']) { await p.goto(url + '#' + h); await p.waitForTimeout(600); await look('m-' + h.replace(/\W/g, '-')); } step('every new screen fits a small phone');
  await p.goto(url + '#home'); await p.getByText('Hello, Asha').waitFor(); await btn('More').click(); await p.getByRole('navigation').getByRole('button', { name: 'Gaps' }).click(); await p.getByRole('heading', { name: 'Knowledge gaps' }).waitFor(); step('phone menu: More, then Gaps');
  assert.deepEqual(errors, [], 'browser errors'); assert.deepEqual([...new Set(problems)], [], 'accessibility or layout problems'); console.log('\nAll browser checks passed.');
} catch (e) { if (shots) await p.screenshot({ path: path.join(shots, 'failed.png') }); console.error(e); console.error([...new Set(problems)].join('\n'), errors); process.exitCode = 1; } finally { await b.close(); await s.stop(); }
