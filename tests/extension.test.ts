import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { ADDRESS, FOLDER_KEY } from '../extension/about.ts';
import { add, begin, dayOf, DONE, finished, how, mark, open, set, week } from '../extension/src/day.ts';
import { welcome } from '../extension/src/remind.ts';
import { closed, left, running, siteOf } from '../extension/src/focus.ts';
test('extension: reminders only at welcome hours', () => {
  assert.deepEqual([8, 9, 17, 18].map((h) => welcome({ from: 9, to: 18 }, h)), [false, true, true, false]); assert.deepEqual([21, 22, 2, 6].map((h) => welcome({ from: 22, to: 6 }, h)), [false, true, true, false]); assert.equal(welcome({ from: 5, to: 5 }, 14), true);
});
test('extension: its address belongs to the key it is loaded with', () => assert.equal([...createHash('sha256').update(Buffer.from(FOLDER_KEY, 'base64')).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join(''), ADDRESS));
test('extension: your own words get the computer voice closest to the guide', async () => {
  Object.assign(globalThis, { __ONLINE__: true, __EXTENSION__: true }); const src = (await import('node:fs')).readFileSync('web/src/speak.ts', 'utf8'), { stripTypeScriptTypes } = await import('node:module'), cut = src.slice(src.indexOf('/** The language of a line'), src.indexOf('/** One soft bell. */')).replaceAll('export ', ''), closest = new Function(stripTypeScriptTypes(cut) + '; return closest;')() as (a: object[], t: string, n: string) => string;
  const all = ['en-US|Microsoft David - English (United States)', 'en-GB|Microsoft George - English (United Kingdom)', 'en-GB|Microsoft Hazel - English (United Kingdom)', 'en-IN|Microsoft Heera - English (India)', 'en-US|Microsoft Zira - English (United States)', 'hi-IN|Microsoft Hemant - Hindi (India)', 'hi-IN|Microsoft Kalpana - Hindi (India)'].map((x) => ({ lang: x.split('|')[0], name: x.split('|')[1] })), who = (t: string, n: string) => closest(all, t, n).split(' ')[1];
  assert.deepEqual([who('I am calm.', 'af_heart'), who('I am calm.', 'am_michael'), who('I am calm.', 'bf_emma'), who('I am calm.', 'bm_george'), who('मैं शांत हूँ।', 'af_heart'), who('मैं शांत हूँ।', 'am_michael')], ['Zira', 'David', 'Hazel', 'George', 'Kalpana', 'Hemant']); assert.equal(closest(all, 'ನಾನು ಶಾಂತ', 'af_heart'), 'device:kn:');
});
test('extension: a site is taken in any way of writing it, and nonsense is refused', () => {
  assert.deepEqual(['https://www.YouTube.com/feed?x=1', 'youtube.com', ' m.facebook.com/ ', 'news.bbc.co.uk'].map(siteOf), ['youtube.com', 'youtube.com', 'm.facebook.com', 'news.bbc.co.uk']);
  for (const bad of ['', 'youtube', 'not a site', 'localhost', '127.0.0.1', 'javascript:alert(1)', '*.com', 'chrome://settings']) assert.equal(siteOf(bad), null, bad);
});
test('extension: sites are closed only while the timer runs, and one can be opened for a few minutes', () => {
  const now = 1_000_000, k = { focus: { start: now, end: now + 60_000, minutes: 1 }, block: { on: true, sites: ['a.com', 'b.com'] }, pass: null as any }; assert.deepEqual(closed(k, now), ['a.com', 'b.com']); assert.deepEqual(closed({ ...k, pass: { site: 'a.com', until: now + 1000 } }, now), ['b.com']); assert.deepEqual(closed({ ...k, pass: { site: 'a.com', until: now - 1 } }, now), ['a.com', 'b.com']); assert.deepEqual(closed({ ...k, block: { ...k.block, on: false } }, now), []); assert.deepEqual(closed(k, now + 60_000), []); assert.equal(running(k, now + 59_999), true); assert.deepEqual([left(61_000), left(59_001), left(-5)], ['1:01', '1:00', '0:00']);
});
test('extension: tasks are added, changed, starred and finished, and old finished ones go', () => {
  let t = add(add([], '  Call   Ravi \n', 1), 'Read', 2); assert.deepEqual(open(t).map((x) => x.title), ['Call Ravi', 'Read']); assert.equal(add(t, '   '), t); t = set(t, t[1].id, { star: true }); assert.deepEqual(open(t).map((x) => x.title), ['Read', 'Call Ravi']); t = set(t, t[0].id, { title: ' ' }); assert.equal(t[0].title, 'Call Ravi', 'an empty title changes nothing'); t = set(t, t[0].id, { title: 'Call Ravi again' }); t = set(t, t[0].id, { done: 5 }); assert.deepEqual([open(t).length, finished(t)[0].title], [1, 'Call Ravi again']); assert.equal(open(set(t, t[0].id, { done: null })).length, 2);
  let many = [] as typeof t; for (let i = 0; i < DONE + 5; i++) { many = add(many, `t${i}`, i); many = set(many, many.at(-1)!.id, { done: i + 1 }); } assert.equal(many.length, DONE); assert.equal(finished(many)[0].title, `t${DONE + 4}`); let full = [] as typeof t; for (let i = 0; i < 500; i++) full = add(full, 'x', i); assert.throws(() => add(full, 'one more'), /full/);
});
test('extension: habits count what was done and do not threaten', () => {
  const now = '2027-03-01', w = week(now); assert.deepEqual([w.length, w[0], w[6]], [7, '2027-02-23', now]); let h = begin([], 'Read a page', false, '2027-02-20'); const id = h[0].id, say = () => how(h[0], now); assert.equal(say(), 'Make it smaller, until you can do it today.'); h = mark(h, id, now, true); assert.equal(say(), '1 time so far.'); h = mark(mark(h, id, '2027-02-28', true), id, '2027-02-28', true); assert.equal(say(), '2 days in a row, 2 in all.'); h = mark(h, id, now, false); assert.equal(say(), '1 time so far.', 'today is not over yet'); h = mark(h, id, '2027-02-28', false); assert.equal(h[0].log.length, 0);
  h = mark(h, id, '2027-02-25', true); assert.match(say(), /^1 time so far\. Everyone misses a day/); h = mark(h, id, '2027-02-10', true); assert.equal(h[0].start, '2027-02-10'); assert.equal(how(begin([], 'x', false, now)[0], now), 'Begin today, as small as you like.'); assert.equal(how(begin([], 'x', true, now)[0], now), 'Tick every day you stay away from it.'); assert.equal(dayOf(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
});
test('extension: it stands alone', async () => {
  const fs = await import('node:fs'), src = fs.readdirSync('extension/src').map((f) => fs.readFileSync(`extension/src/${f}`, 'utf8')).join('\n'), build = fs.readFileSync('vite.extension.ts', 'utf8'); for (const w of ['127.0.0.1', 'localhost', 'questionnaire.suprasuta.in', 'onMessageExternal', 'XMLHttpRequest', 'WebSocket', 'executeScript']) assert.ok(!src.includes(w), w); assert.ok(!build.includes('externally_connectable')); assert.match(build, /permissions: \['storage', 'alarms', 'notifications', 'declarativeNetRequestWithHostAccess'\]/); assert.match(build, /connect-src 'self' blob:;/);
});
