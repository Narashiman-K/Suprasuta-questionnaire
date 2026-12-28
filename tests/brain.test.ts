import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anagram, cells, clash, face, flip, FORMS, judge, logic, matched, maths, missing, nextLevel, sequence, solutions, sudoku, WORDS } from '../web/src/puzzles.ts';
const rnd = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

test('sums and number patterns are right, with one correct option', () => {
  for (let i = 0; i < 4000; i++) { const r = rnd(i), l = 1 + (i % 10), m = maths(l, r); const e = m.q.includes('% of') ? m.q.replace(/(\d+)% of (\d+)/, '$1*$2/100') : m.q.replace('−', '-').replace('×', '*').replace('÷', '/'); assert.equal(Function(`return ${e}`)(), m.a, m.q); assert.ok(Number.isInteger(m.a) && m.a >= 0, m.q);
    const s = sequence(l, r); assert.equal(new Set(s.options).size, 4); assert.equal(s.options.filter((x) => x === s.a).length, 1); assert.equal(s.shown.length, 5); assert.ok([...s.shown, s.a].every(Number.isInteger)); }
});
test('every sudoku has exactly one solution', () => { for (let i = 0; i < 60; i++) { const s = sudoku(1 + (i % 10), rnd(i + 1)); assert.equal(solutions(s.start), 1); assert.ok(s.full.every((v, j) => v >= 1 && v <= 6 && !clash(s.full, j, v))); assert.ok(s.start.every((v, j) => !v || v === s.full[j])); assert.ok(s.start.includes(0)); } });
test('reasoning puzzles: what is called certain is certain, and the rest is not', () => {
  // Brute force over every small world: 3 things, each in or out of three groups.
  const T = [0, 1, 2], worlds = [...Array(512).keys()].map((w) => (g: number, t: number) => !!((w >> (g * 3 + t)) & 1)), P = (s: string) => { const m = s.match(/^(All|No|Some) (\w) are (\w)\.$/)!, a = 'abc'.indexOf(m[2]), b = 'abc'.indexOf(m[3]); return (w: (g: number, t: number) => boolean) => m[1] === 'All' ? T.every((t) => !w(a, t) || w(b, t)) : m[1] === 'No' ? T.every((t) => !(w(a, t) && w(b, t))) : T.some((t) => w(a, t) && w(b, t)); };
  let n = 0; for (const f of FORMS) { const [given, claim] = f.make('a', 'b', 'c'); if (/rain/.test(claim)) continue; n++; const g = given.map(P), c = P(claim); assert.equal(worlds.filter((w) => g.every((x) => x(w))).every(c), f.valid, claim); } assert.equal(n, 6); for (let i = 0; i < 200; i++) assert.match(logic(rnd(i)).claim, /^[A-Z].*\.$/);
});
test('word, pattern and code exercises', () => {
  for (let i = 0; i < 500; i++) { const r = rnd(i), m = missing(1 + (i % 10), r); assert.ok(m.fresh.every((w) => !m.first.includes(w) && m.second.includes(w))); assert.equal(m.second.length, m.first.length); assert.equal(m.second.filter((w) => !m.first.includes(w)).length, m.fresh.length); const a = anagram(1 + (i % 10), r); assert.notEqual(a.letters, a.word); assert.equal([...a.letters].sort().join(), [...a.word].sort().join()); const c = cells(4, 6, r); assert.equal(new Set(c).size, 6); assert.deepEqual(c.map((x) => flip(flip(x, 4), 4)), c); assert.ok(face(r).says.length > 5); }
  assert.equal(new Set(WORDS).size, WORDS.length); assert.deepEqual(matched(['apple', 'scissors', 'shoe', 'key'], 'Apples, SCISSORS and shoes; monkey'), ['apple', 'scissors', 'shoe']);
  assert.deepEqual(judge([1, 1, 2, 3], [1, 2, 1, 4]), { place: 1, elsewhere: 2 }); assert.deepEqual(judge([0, 0, 1, 1], [1, 1, 0, 0]), { place: 0, elsewhere: 4 }); assert.deepEqual(judge([2, 2, 2, 2], [2, 3, 3, 3]), { place: 1, elsewhere: 0 });
});
test('levels move one step at a time and stay in range', () => { const l = (score: number, level: number | null) => nextLevel([{ score, level }]); assert.equal(nextLevel([]), 1); assert.equal(l(80, 3), 4); assert.equal(l(60, 3), 3); assert.equal(l(40, 3), 2); assert.equal(l(0, 1), 1); assert.equal(l(100, 10), 10); assert.equal(l(90, null), 1); });
