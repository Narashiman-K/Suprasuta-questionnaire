// Puzzle makers. Pure functions with a replaceable random source, so every one of them can be tested. All puzzles are made here, none are copied from a book.
export type Rnd = () => number;
export const pick = <T,>(a: readonly T[], r: Rnd = Math.random): T => a[Math.floor(r() * a.length)];
export const mix = <T,>(a: readonly T[], r: Rnd = Math.random): T[] => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
export const int = (lo: number, hi: number, r: Rnd) => lo + Math.floor(r() * (hi - lo + 1));
export const WORDS = 'anchor apple arrow basket bell bicycle blanket bottle bridge broom bucket butter button camel candle carpet castle chair cherry clock cloud coconut coin compass crown curtain desk dolphin donkey door drum eagle elephant feather fence flute forest fountain garden ginger glove guitar hammer harbour helmet honey island jacket jug kettle key kite ladder lamp lantern leaf lemon letter lion magnet mango market mirror monkey mountain necklace needle onion orange oven paint parrot peacock pencil pepper piano pillow pocket potato pumpkin rabbit ribbon river rocket saddle sailor scissors shell shoe spoon stone sugar table teapot tent tiger towel train trumpet tunnel turtle umbrella vase violin wallet waterfall wheel whistle window'.split(' ');
export const NAMES = 'Aarav Aisha Amelia Anand Beatriz Carlos Chen Deepa Elena Farah Grace Hassan Imran Isla Jamal Kavya Kenji Lakshmi Leila Marcus Meera Nadia Oliver Priya Rohan Sofia Tariq Uma Vikram Wei Yusuf Zara'.split(' ');
/** Level goes up after a strong round and down after a weak one, one step at a time. */
export function nextLevel(past: { score: number; level: number | null }[]): number { const l = past.filter((x) => x.level).at(-1); if (!l) return 1; return Math.min(10, Math.max(1, l.level! + (l.score >= 80 ? 1 : l.score < 50 ? -1 : 0))); }
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
/** Words found in free writing. Singular and plural count as the same word. */
export function matched(list: string[], text: string): string[] { const got = new Set(text.split(/[^A-Za-z]+/).map(plain).flatMap((w) => [w, w.replace(/s$/, ''), w.replace(/es$/, '')])); return list.filter((w) => got.has(plain(w)) || got.has(plain(w).replace(/s$/, ''))); }

export function missing(level: number, r: Rnd = Math.random) { const n = 10 + level * 2, k = 3 + Math.floor(level / 2), all = mix(WORDS, r).slice(0, n + k), first = all.slice(0, n), fresh = all.slice(n); return { first, second: mix([...mix(first, r).slice(0, n - k), ...fresh], r), fresh }; }
export function cells(size: number, k: number, r: Rnd = Math.random) { return mix([...Array(size * size).keys()], r).slice(0, k).sort((a, b) => a - b); }
export const flip = (c: number, size: number) => Math.floor(c / size) * size + (size - 1 - (c % size));

export function maths(level: number, r: Rnd = Math.random): { q: string; a: number } {
  const kind = pick(level < 3 ? ['+', '-'] : level < 5 ? ['+', '-', '×'] : ['+', '-', '×', '÷', '%'], r), m = level * 15 + 5;
  if (kind === '+') { const a = int(5, m, r), b = int(5, m, r); return { q: `${a} + ${b}`, a: a + b }; }
  if (kind === '-') { const a = int(3, m, r), b = int(3, m, r); return { q: `${a + b} − ${a}`, a: b }; }
  if (kind === '×') { const a = int(3, 4 + level, r), b = int(3, 9 + level, r); return { q: `${a} × ${b}`, a: a * b }; }
  if (kind === '÷') { const a = int(3, 4 + level, r), b = int(3, 9 + level, r); return { q: `${a * b} ÷ ${a}`, a: b }; }
  const p = pick([10, 20, 25, 50, 75], r), n = int(1, 6 + level, r) * 20; return { q: `${p}% of ${n}`, a: (p * n) / 100 };
}
export function sequence(level: number, r: Rnd = Math.random): { shown: number[]; a: number; rule: string; options: number[] } {
  const t = int(0, Math.min(5, level), r), s = int(1, 9, r), d = int(2, 4 + level, r), v: number[] = []; let rule = '';
  if (t === 0) { for (let i = 0; i < 6; i++) v.push(s + d * i); rule = `Add ${d} each time.`; }
  else if (t === 1) { const top = s + d * 6; for (let i = 0; i < 6; i++) v.push(top - d * i); rule = `Take away ${d} each time.`; }
  else if (t === 2) { let x = s; for (let i = 0; i < 6; i++) { v.push(x); x += i + 1; } rule = 'The step grows by one each time: add 1, then 2, then 3.'; }
  else if (t === 3) { const k = int(2, 3, r), a = int(1, 4, r); for (let i = 0; i < 6; i++) v.push(a * k ** i); rule = `Multiply by ${k} each time.`; }
  else if (t === 4) { let x = s; const e = int(1, d - 1, r); for (let i = 0; i < 6; i++) { v.push(x); x += i % 2 ? -e : d; } rule = `Add ${d}, then take away ${e}, and repeat.`; }
  else { v.push(int(1, 5, r), int(2, 7, r)); while (v.length < 6) v.push(v.at(-1)! + v.at(-2)!); rule = 'Each number is the sum of the two before it.'; }
  const a = v[5], near = new Set<number>([a]); while (near.size < 4) { const x = a + pick([-1, 1], r) * int(1, Math.max(4, d + 2), r); near.add(x); } return { shown: v.slice(0, 5), a, rule, options: mix([...near], r) };
}
const NONSENSE = ['blickets', 'dorvs', 'fennicks', 'glims', 'hurlocks', 'juppers', 'larnets', 'mibs', 'nortles', 'quibbins', 'ravits', 'sollups', 'tazmers', 'wugs'];
/** Each form is a known valid or invalid argument, with the reason. Made-up words keep the reasoning apart from what one already believes. */
export const FORMS: { valid: boolean; make: (a: string, b: string, c: string) => [string[], string, string] }[] = [
  { valid: true, make: (a, b, c) => [[`All ${a} are ${b}.`, `All ${b} are ${c}.`], `All ${a} are ${c}.`, `${a} sit inside ${b}, and ${b} sit inside ${c}.`] },
  { valid: true, make: (a, b, c) => [[`No ${a} are ${b}.`, `All ${c} are ${a}.`], `No ${c} are ${b}.`, `${c} are all ${a}, and none of those are ${b}.`] },
  { valid: true, make: (a, b, c) => [[`Some ${a} are ${b}.`, `All ${b} are ${c}.`], `Some ${a} are ${c}.`, `The ${a} that are ${b} must also be ${c}.`] },
  { valid: true, make: (a, b) => [[`If it rains, the ${a} hide.`, `The ${a} are not hiding.`, `The ${b} are asleep.`], 'It is not raining.', `Rain would have made the ${a} hide. The ${b} do not matter here.`] },
  { valid: false, make: (a, b, c) => [[`All ${a} are ${b}.`, `All ${c} are ${b}.`], `All ${a} are ${c}.`, `Both are kinds of ${b}, but nothing says they overlap.`] },
  { valid: false, make: (a, b) => [[`All ${a} are ${b}.`], `All ${b} are ${a}.`, `There may be ${b} that are not ${a}.`] },
  { valid: false, make: (a, b) => [[`If it rains, the ${a} hide.`, `The ${a} are hiding.`, `The ${b} are asleep.`], 'It is raining.', `The ${a} may be hiding for another reason.`] },
  { valid: false, make: (a, b, c) => [[`Some ${a} are ${b}.`, `Some ${b} are ${c}.`], `Some ${a} are ${c}.`, `They may be different ${b}.`] },
];
export function logic(r: Rnd = Math.random) { const f = pick(FORMS, r), [a, b, c] = mix(NONSENSE, r), [given, claim, why] = f.make(a, b, c), up = (s: string) => s[0].toUpperCase() + s.slice(1); return { given: given.map(up), claim: up(claim), why: up(why), valid: f.valid }; }
const LONG = 'umbrella mountain elephant scissors dolphin lantern trumpet blanket pumpkin necklace fountain coconut waterfall peacock whistle bicycle harbour monkey kettle window'.split(' ');
export function anagram(level: number, r: Rnd = Math.random) { const ws = LONG.filter((w) => w.length >= Math.min(8, 5 + Math.floor(level / 2))), w = pick(ws, r); let s = w; while (s === w) s = mix([...w], r).join(''); return { word: w, letters: s }; }

const box = (i: number) => Math.floor(Math.floor(i / 6) / 2) * 2 + Math.floor((i % 6) / 3);
export const clash = (g: number[], i: number, v: number) => g.some((x, j) => j !== i && x === v && (Math.floor(i / 6) === Math.floor(j / 6) || i % 6 === j % 6 || box(i) === box(j)));
export function solutions(g: number[], cap = 2): number { const i = g.indexOf(0); if (i < 0) return 1; let n = 0; for (let v = 1; v <= 6 && n < cap; v++) if (!clash(g, i, v)) { const h = [...g]; h[i] = v; n += solutions(h, cap - n); } return n; }
/** A 6 by 6 sudoku with exactly one solution. */
export function sudoku(level: number, r: Rnd = Math.random) {
  const fill = (g: number[]): number[] | null => { const i = g.indexOf(0); if (i < 0) return g; for (const v of mix([1, 2, 3, 4, 5, 6], r)) if (!clash(g, i, v)) { const h = [...g]; h[i] = v; const z = fill(h); if (z) return z; } return null; };
  const full = fill(Array(36).fill(0))!, g = [...full]; let holes = Math.min(24, 10 + level * 2); for (const i of mix([...Array(36).keys()], r)) { if (!holes) break; const v = g[i]; g[i] = 0; if (solutions(g) === 1) holes--; else g[i] = v; } return { start: g, full };
}
/** Code breaker: how many are right and in place, and how many are right but elsewhere. */
export function judge(code: number[], guess: number[]) { const place = code.filter((x, i) => guess[i] === x).length, both = [...new Set(code)].reduce((s, v) => s + Math.min(code.filter((x) => x === v).length, guess.filter((x) => x === v).length), 0); return { place, elsewhere: both - place }; }
export type Face = { skin: string; hair: string; style: number; glasses: boolean; beard: boolean; top: string; says: string };
export function face(r: Rnd = Math.random): Face {
  const H: [string, string][] = [['#1d1a18', 'black'], ['#6b4226', 'brown'], ['#b5651d', 'ginger'], ['#d9b45b', 'fair'], ['#b9bcc4', 'grey']], T: [string, string][] = [['#c2457f', 'pink'], ['#1f9a96', 'green'], ['#5b8fd0', 'blue'], ['#d99a2b', 'yellow'], ['#7c5cc4', 'purple']], [hair, hn] = pick(H, r), [top, tn] = pick(T, r), style = int(0, 3, r), glasses = r() < 0.4, beard = style !== 1 && r() < 0.35;
  return { skin: pick(['#f1c9a5', '#d8a47a', '#a8714a', '#74492e'], r), hair, style, glasses, beard, top, says: `${['short', 'long', 'curly', 'spiky'][style]} ${hn} hair, ${glasses ? 'glasses, ' : ''}${beard ? 'a beard, ' : ''}a ${tn} top` };
}
