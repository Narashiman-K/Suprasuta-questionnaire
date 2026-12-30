import assert from 'node:assert/strict';
import { test } from 'node:test';
import { files } from '../server/kokoro-files.ts';
import { guess, numberWords, Pronouncer, readWords, spell } from '../server/pronounce.ts';
import { gunzipSync } from 'node:zlib';
import { IDEAS, SPOKEN } from '../shared/guidance.ts';
const of = async (k: 'us' | 'gb') => new Pronouncer(readWords(gunzipSync(await files.words(k)).toString()), k === 'gb'), us = await of('us'), gb = await of('gb');
const SIGNS = /^[A-Zɐ-ʧa-zæðŋɑɔəɛɜɡɪɹɾʃʊʌʒʤʧˈˌːθᵊᵻɒ;:,.!?—…()“” ]*$/u;
test('pronunciation: numbers, money, dates and short forms become words', () => {
  assert.equal(numberWords(0), 'zero'); assert.equal(numberWords(1_204_017), 'one million two hundred and four thousand and seventeen'); for (const [a, b] of [['$12.50', 'twelve dollars and fifty cents'], ['£1', 'one pound'], ['₹250', 'two hundred and fifty rupees'], ['3.5%', 'three point five percent'], ['in 2026', 'in twenty twenty six'], ['in 2005', 'in two thousand and five'], ['1905', 'nineteen oh five'], ['the 1990s', 'the nineteen nineties'], ['the 21st', 'the twenty first'], ['at 9:05', 'at nine oh five'], ['7:00', "seven o'clock"], ['1,200 books', 'one thousand two hundred books'], ['-5', 'minus five'], ['e.g. tea & milk', 'for example tea and milk'], ['Dr. Rao', 'doctor Rao']]) assert.equal(spell(a), b);
});
test('pronunciation: one word, two readings', () => {
  assert.match(us.text('I use it.'), /jˈuz/); assert.match(us.text('the use of it'), /jˈus/); assert.match(us.text('I will read.'), /ɹˈid/); assert.match(us.text('I have read it.'), /ɹˈɛd/); assert.match(us.text('to live well'), /lˈɪv/); assert.ok(us.text('the apple').startsWith('ði ')); assert.ok(us.text('the pear').startsWith('ðə ')); assert.notEqual(us.text('I can dance'), gb.text('I can dance'), 'American and British differ');
});
test('pronunciation: endings, letters, joined words and words nobody knows', () => {
  assert.equal(us.text('healthspans'), us.text('healthspan') + 'z'); assert.match(us.text('SQL APIs'), /^ˌɛskjˌuˈɛl .*z$/); for (const w of ['Narashiman', 'Bengaluru', 'Kubernetes', 'pranayama', 'Vishwakarma', 'zxq', 'Þórr']) assert.ok(us.text(w).length > 0 || !/[a-z]/i.test(w), w); assert.equal(guess('hope'), 'hˈOp'); assert.equal(guess(''), '');
});
test('pronunciation: everything it makes can be read by the voice, and strange input is harmless', () => {
  for (const t of [...SPOKEN, ...IDEAS, 'She said "stop" (twice) — at 9:05…', '€3,50 + 4 = ?', "Don't! rock'n'roll 'tis", '😀 नमस्ते 你好', '<script>alert(1)</script>', '', '1'.repeat(400), 'a'.repeat(300)]) for (const p of [us, gb]) assert.match(p.text(t), SIGNS, t.slice(0, 60)); assert.ok(us.text('Rest here. Breathe.').includes('.')); assert.match(us.text('She said "stop".'), /“stˈɑp”\./);
});
