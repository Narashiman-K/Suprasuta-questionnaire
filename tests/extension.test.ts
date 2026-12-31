import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { check, EXTENSIONS, FOLDER_KEY } from '../shared/companion.ts';
import { welcome } from '../extension/src/remind.ts';
import { closed, left, running, siteOf } from '../extension/src/focus.ts';
const words = { type: 'words', affirmations: ['I am calm.'], affirmationLists: [{ name: 'Desk', lines: ['I begin.'] }], wish: '', guideVoice: 'af_heart', whisperVoice: '' }, voice = { type: 'voice', voice: 'af_heart', text: 'I am calm.', kind: 'audio/wav', data: 'UklGRg==' };
test('extension: takes only what it expects, even from the own website', () => {
  assert.deepEqual(check({ type: 'hello', more: 1 }), { type: 'hello' }); assert.deepEqual(check({ ...words, agreed: true, remind: { every: 1 } }), words, 'nothing else can be set from outside'); assert.deepEqual(check(voice), voice);
  for (const bad of [null, 'hello', {}, { type: 'other' }, { ...words, affirmations: ['x'.repeat(201)] }, { ...words, affirmations: Array(31).fill('x') }, { ...words, affirmations: [5] }, { ...words, affirmationLists: [{ name: '', lines: ['x'] }] }, { ...words, affirmationLists: [{ name: 'x', lines: [] }] }, { ...words, wish: 'x'.repeat(201) }, { ...voice, voice: '../x' }, { ...voice, kind: 'text/html' }, { ...voice, data: '<script>' }, { ...voice, text: ' ' }]) assert.equal(check(bad), null, JSON.stringify(bad)?.slice(0, 80));
});
test('extension: reminders only at welcome hours', () => {
  assert.deepEqual([8, 9, 17, 18].map((h) => welcome({ from: 9, to: 18 }, h)), [false, true, true, false]); assert.deepEqual([21, 22, 2, 6].map((h) => welcome({ from: 22, to: 6 }, h)), [false, true, true, false]); assert.equal(welcome({ from: 5, to: 5 }, 14), true);
});
test('extension: its address belongs to the key it is loaded with', () => assert.equal([...createHash('sha256').update(Buffer.from(FOLDER_KEY, 'base64')).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join(''), EXTENSIONS[0]));
test('extension: your own words get the computer voice closest to the guide', async () => {
  Object.assign(globalThis, { __ONLINE__: true, __EXTENSION__: true }); const src = (await import('node:fs')).readFileSync('web/src/speak.ts', 'utf8'), { stripTypeScriptTypes } = await import('node:module'), cut = src.slice(src.indexOf('/** The language of a line'), src.indexOf('/** One soft bell. */')).replaceAll('export ', ''), closest = new Function(stripTypeScriptTypes(cut) + '; return closest;')() as (a: object[], t: string, n: string) => string;
  const all = ['en-US|Microsoft David - English (United States)', 'en-GB|Microsoft George - English (United Kingdom)', 'en-GB|Microsoft Hazel - English (United Kingdom)', 'en-IN|Microsoft Heera - English (India)', 'en-US|Microsoft Zira - English (United States)', 'hi-IN|Microsoft Hemant - Hindi (India)', 'hi-IN|Microsoft Kalpana - Hindi (India)'].map((x) => ({ lang: x.split('|')[0], name: x.split('|')[1] })), who = (t: string, n: string) => closest(all, t, n).split(' ')[1];
  assert.deepEqual([who('I am calm.', 'af_heart'), who('I am calm.', 'am_michael'), who('I am calm.', 'bf_emma'), who('I am calm.', 'bm_george'), who('मैं शांत हूँ।', 'af_heart'), who('मैं शांत हूँ।', 'am_michael')], ['Zira', 'David', 'Hazel', 'George', 'Kalpana', 'Hemant']); assert.equal(closest(all, 'ನಾನು ಶಾಂತ', 'af_heart'), 'device:kn:');
});
test('extension: a site is taken in any way of writing it, and the app itself can never be closed', () => {
  assert.deepEqual(['https://www.YouTube.com/feed?x=1', 'youtube.com', ' m.facebook.com/ ', 'news.bbc.co.uk'].map(siteOf), ['youtube.com', 'youtube.com', 'm.facebook.com', 'news.bbc.co.uk']);
  for (const bad of ['', 'youtube', 'not a site', 'localhost', '127.0.0.1', 'https://questionnaire.suprasuta.in/x', 'suprasuta.in', 'javascript:alert(1)', '*.com', 'chrome://settings']) assert.equal(siteOf(bad), null, bad);
});
test('extension: sites are closed only while the timer runs, and one can be opened for a few minutes', () => {
  const now = 1_000_000, k = { focus: { start: now, end: now + 60_000, minutes: 1 }, block: { on: true, sites: ['a.com', 'b.com'] }, pass: null as any }; assert.deepEqual(closed(k, now), ['a.com', 'b.com']); assert.deepEqual(closed({ ...k, pass: { site: 'a.com', until: now + 1000 } }, now), ['b.com']); assert.deepEqual(closed({ ...k, pass: { site: 'a.com', until: now - 1 } }, now), ['a.com', 'b.com']); assert.deepEqual(closed({ ...k, block: { ...k.block, on: false } }, now), []); assert.deepEqual(closed(k, now + 60_000), []); assert.equal(running(k, now + 59_999), true); assert.deepEqual([left(61_000), left(59_001), left(-5)], ['1:01', '1:00', '0:00']);
});
