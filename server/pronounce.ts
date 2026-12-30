// Turns English text into the sound signs that the narrator reads. Our own program, with the dictionary of the Misaki project (Apache 2.0).
// It replaces eSpeak NG, whose licence (GPL) would not allow this app to be sold as a closed product.
export type Words = Map<string, string>;
/** One word per line: the word, a tab, how it sounds. Words with several readings: "default|VERB=…|NOUN=…". */
export function readWords(text: string): Words { const m: Words = new Map(); for (const l of text.split('\n')) { const i = l.indexOf('\t'); if (i > 0) m.set(l.slice(0, i), l.slice(i + 1)); } return m; }

const VOWELS = 'AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻɐᵊ', isVowel = (c?: string) => !!c && VOWELS.includes(c), ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = ' ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function numberWords(n: number): string {
  if (n < 20) return ONES[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : ''); if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${numberWords(n % 100)}` : ''}`;
  for (const [v, w] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']] as const) if (n >= v) { const r = n % v; return `${numberWords(Math.floor(n / v))} ${w}${r ? (r < 100 ? ' and ' : ' ') + numberWords(r) : ''}`; } return String(n);
}
const ORD: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
const ordinal = (n: number) => numberWords(n).replace(/[a-z]+$/, (w) => ORD[w] ?? (w.endsWith('y') ? w.slice(0, -1) + 'ieth' : w + 'th')), digits = (s: string) => [...s].map((d) => ONES[+d]).join(' ');
const year = (n: number) => { const a = Math.floor(n / 100), b = n % 100; return n >= 2000 && n < 2010 ? numberWords(n) : `${numberWords(a)} ${b === 0 ? 'hundred' : b < 10 ? `oh ${ONES[b]}` : numberWords(b)}`; };
const amount = (s: string): string => { const [a, b] = s.replaceAll(',', '').split('.'); return (a.length > 15 ? digits(a) : numberWords(Number(a || 0))) + (b ? ` point ${digits(b)}` : ''); };
/** Figures, signs and money as words. */
export function spell(text: string): string {
  const N = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
  return text.normalize('NFKC').replace(/[‘’´`]/g, "'").replace(/[“”«»]/g, '"').replace(/\s*[–—]\s*/g, ' — ').replace(/\.{3,}/g, '…')
    .replace(new RegExp(`([$£€₹])\\s?${N}`, 'g'), (_, c, n) => { const [a, b] = n.replaceAll(',', '').split('.'), [big, small] = ({ $: ['dollar', 'cent'], '£': ['pound', 'pence'], '€': ['euro', 'cent'], '₹': ['rupee', 'paisa'] } as any)[c], end = small === 'cent' && b && +b.padEnd(2, '0') !== 1 ? 's' : ''; return `${amount(a)} ${big}${+a === 1 ? '' : 's'}${b && b.length < 3 && +b ? ` and ${numberWords(+b.padEnd(2, '0'))} ${small}${end}` : ''}`; })
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => `${numberWords(+h)} ${+m === 0 ? "o'clock" : +m < 10 ? `oh ${ONES[+m]}` : numberWords(+m)}`).replace(new RegExp(`${N}\\s?%`, 'g'), (_, n) => `${amount(n)} percent`).replace(/\b(\d{1,4})(st|nd|rd|th)\b/gi, (_, n) => ordinal(+n))
    .replace(/\b(1[1-9]\d\d|20\d\d)(s?)\b(?![.,]\d)/g, (_, n, s) => (s ? year(+n).replace(/y$/, 'ie') + 's' : year(+n))).replace(new RegExp(`(^|[\\s("])-${N}`, 'g'), (_, a, n) => `${a}minus ${amount(n)}`).replace(new RegExp(N, 'g'), (_, n) => ` ${amount(n)} `).replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/=/g, ' equals ').replace(/@/g, ' at ').replace(/\be\.g\./gi, 'for example').replace(/\bi\.e\./gi, 'that is').replace(/\betc\./gi, 'et cetera').replace(/\bvs\.?(?=\s)/gi, 'versus').replace(/\b(Mr|Mrs|Ms|Dr|Prof)\./g, (_, w) => ({ Mr: 'mister', Mrs: 'missus', Ms: 'miz', Dr: 'doctor', Prof: 'professor' })[w as string]!).replace(/\s+/g, ' ').trim();
}

// For words that no dictionary knows: common English spelling, longest pattern first. Not perfect, but always speakable.
const RULES: [string, string][] = ([['tion', 'ʃən'], ['sion', 'ʒən'], ['ture', 'ʧəɹ'], ['ough', 'O'], ['augh', 'ɔ'], ['eigh', 'A'], ['tch', 'ʧ'], ['sch', 'sk'], ['igh', 'I'], ['dge', 'ʤ'], ['ous', 'əs'], ['air', 'ɛɹ'], ['ear', 'ɪɹ'], ['eer', 'ɪɹ'], ['oor', 'ɔɹ'], ['our', 'ɔɹ'], ['que', 'k'], ['ch', 'ʧ'], ['sh', 'ʃ'], ['th', 'θ'], ['ph', 'f'], ['wh', 'w'], ['ck', 'k'], ['ng', 'ŋ'], ['qu', 'kw'], ['gh', 'ɡ'], ['kn', 'n'], ['wr', 'ɹ'], ['bh', 'b'], ['dh', 'd'], ['kh', 'k'], ['jh', 'ʤ'], ['ee', 'i'], ['ea', 'i'], ['oo', 'u'], ['ai', 'A'], ['ay', 'A'], ['oa', 'O'], ['ow', 'W'], ['ou', 'W'], ['oi', 'Y'], ['oy', 'Y'], ['au', 'ɔ'], ['aw', 'ɔ'], ['ew', 'u'], ['ie', 'i'], ['ei', 'A'], ['eu', 'ju'], ['ue', 'u'], ['aa', 'ɑ'], ['ii', 'i'], ['uu', 'u'], ['ar', 'ɑɹ'], ['er', 'əɹ'], ['ir', 'ɜɹ'], ['or', 'ɔɹ'], ['ur', 'ɜɹ'], ['a', 'æ'], ['b', 'b'], ['c', 'k'], ['d', 'd'], ['e', 'ɛ'], ['f', 'f'], ['g', 'ɡ'], ['h', 'h'], ['i', 'ɪ'], ['j', 'ʤ'], ['k', 'k'], ['l', 'l'], ['m', 'm'], ['n', 'n'], ['o', 'ɑ'], ['p', 'p'], ['q', 'k'], ['r', 'ɹ'], ['s', 's'], ['t', 't'], ['u', 'ʌ'], ['v', 'v'], ['w', 'w'], ['x', 'ks'], ['y', 'j'], ['z', 'z']] as [string, string][]);
const LONG: Record<string, string> = { a: 'A', e: 'i', i: 'I', o: 'O', u: 'u', y: 'I' };
export function guess(word: string): string {
  const w = word.toLowerCase().normalize('NFD').replace(/[^a-z]/g, ''); let out = '', i = 0;
  while (i < w.length) {
    const c = w[i], rest = w.slice(i), last = i === w.length - 1;
    if (i > 0 && c === w[i - 1] && !'aeiou'.includes(c)) { i++; continue; } // a double letter is one sound
    if (last && c === 'e' && w.length > 2 && /[aeiouy]/.test(w.slice(0, -1))) { i++; continue; }
    if (last && c === 'y') { out += w.length > 3 ? 'i' : 'I'; i++; continue; } if (last && c === 'a') { out += 'ə'; i++; continue; } if (last && c === 'o') { out += 'O'; i++; continue; } if (last && (c === 'i' || c === 'u')) { out += c; i++; continue; }
    if ('aeiouy'.includes(c) && (i > 0 || c !== 'y') && /^[aeiouy][bcdfgklmnprstvz]e(s|d)?$/.test(rest)) { out += LONG[c]; i++; continue; } // "e" at the end makes the vowel long: hope, like
    if (c === 'y' && i > 0) { out += 'ɪ'; i++; continue; } if (c === 'c' && 'eiy'.includes(w[i + 1] ?? '-')) { out += 's'; i++; continue; } if (c === 'g' && 'eiy'.includes(w[i + 1] ?? '-') && i > 0) { out += 'ʤ'; i++; continue; }
    const r = RULES.find(([p]) => rest.startsWith(p)); if (!r) { i++; continue; } out += r[1]; i += r[0].length;
  }
  return stress(out);
}
/** Puts the main stress on a word that has none: before the vowel, on the first part of it, or on the last but one in longer words. */
function stress(ps: string, sign = 'ˈ'): string { if (/[ˈˌ]/.test(ps)) return ps; const v = [...ps].map((c, i) => (isVowel(c) && c !== 'ə' && c !== 'ᵊ' && c !== 'ᵻ' ? i : -1)).filter((i) => i >= 0); if (!v.length) return ps; const at = v[v.length > 2 ? v.length - 2 : 0]; return ps.slice(0, at) + sign + ps.slice(at); }

const AFTER_TO = new Set("to will would can could shall should may might must i you we they not don't didn't can't won't let's please who and".split(' ')), BEFORE_NOUN = new Set('the a an my your his her its our their this that these those some any no each every of in on with for'.split(' ')), HAVE = new Set("have has had having been be is was were are am 've i've you've we've they've".split(' '));
export class Pronouncer {
  words: Words; british: boolean;
  constructor(words: Words, british = false) { this.words = words; this.british = british; }
  #known(w: string) { return this.words.get(w) ?? (w !== w.toLowerCase() ? this.words.get(w.toLowerCase()) : this.words.get(w[0]?.toUpperCase() + w.slice(1))); }
  /** Chooses between readings such as "to use" and "the use" by the word in front. */
  #reading(entry: string, before: string, end: boolean) {
    if (!entry.includes('|')) return entry; const [plain, ...more] = entry.split('|'), by = new Map(more.map((x) => x.split('=') as [string, string])), b = before.toLowerCase();
    if (end && by.has('None')) return by.get('None')!; if (HAVE.has(b) && by.has('VBN')) return by.get('VBN')!; if (AFTER_TO.has(b) && by.has('VERB')) return by.get('VERB')!; if (BEFORE_NOUN.has(b) && by.has('NOUN')) return by.get('NOUN')!; return plain;
  }
  #ending(w: string, before: string, end: boolean): string | null {
    const gb = this.british, small = gb ? 'ɪ' : 'ᵻ', get = (s: string) => { const e = s.length > 1 ? this.#known(s) : undefined; return e ? this.#reading(e, before, end) : null; }, tap = (s: string) => !gb && s.at(-1) === 't' && isVowel(s.at(-2));
    const s = (x: string) => x + ('ptkfθ'.includes(x.at(-1)!) ? 's' : 'szʃʒʧʤ'.includes(x.at(-1)!) ? `${small}z` : 'z'), d = (x: string) => (x.at(-1) === 't' ? (tap(x) ? x.slice(0, -1) + 'ɾᵻd' : `${x}${small}d`) : x.at(-1) === 'd' ? `${x}${small}d` : x + ('pkfθʃsʧ'.includes(x.at(-1)!) ? 't' : 'd')), ing = (x: string) => (tap(x) ? x.slice(0, -1) + 'ɾɪŋ' : (gb && /[əː]$/.test(x) ? `${x}ɹ` : x) + 'ɪŋ');
    const l = w.toLowerCase(), t = (f: (x: string) => string, ...stems: (string | false)[]) => { for (const q of stems) { const x = q && get(q); if (x) return f(x); } return null; }, twice = (n: number) => /([bdgklmnprt])\1$/.test(l.slice(0, -n)) && l.slice(0, -n - 1);
    if (/s'?$/.test(l) && !l.endsWith('ss')) { const x = l.replace(/'$/, ''); const r = t(s, x.endsWith("'s") ? x.slice(0, -2) : x.slice(0, -1), x.endsWith('es') && x.slice(0, -2), x.endsWith('ies') && x.slice(0, -3) + 'y'); if (r) return r; }
    if (l.endsWith('ed')) { const r = t(d, l.slice(0, -1), l.slice(0, -2), twice(2), l.endsWith('ied') && l.slice(0, -3) + 'y'); if (r) return r; } if (l.endsWith('ing')) { const r = t(ing, l.slice(0, -3), l.slice(0, -3) + 'e', twice(3)); if (r) return r; }
    if (l.endsWith('ly')) { const r = t((x) => x + 'li', l.slice(0, -2)); if (r) return r; } if (l.endsWith('ness')) { const r = t((x) => x + 'nəs', l.slice(0, -4), l.endsWith('iness') && l.slice(0, -5) + 'y'); if (r) return r; } if (l.endsWith('less')) { const r = t((x) => x + 'ləs', l.slice(0, -4)); if (r) return r; } if (l.endsWith('n\'t')) { const r = t((x) => x + 'ᵊnt', l.slice(0, -3)); if (r) return r; }
    for (const [p, q] of [['un', 'ʌn'], ['re', 'ɹi'], ['non', 'nɑn'], ['pre', 'pɹi'], ['mis', 'mɪs'], ['over', 'ˌOvəɹ'], ['micro', 'mˌIkɹO'], ['multi', 'mˌʌlti'], ['auto', 'ˌɔɾO'], ['anti', 'ˌænti']]) if (l.startsWith(p) && l.length > p.length + 3) { const r = get(l.slice(p.length)); if (r) return (gb ? q.replace('ɾ', 't').replace('O', 'Q').replace(/əɹ$/, 'ə') : q) + r; }
    return null;
  }
  #letters(w: string) { const p = [...w.toUpperCase()].filter((c) => /[A-Z]/.test(c)).map((c) => (this.words.get(c) ?? this.words.get(c.toLowerCase()) ?? '').split('|')[0].replace(/[ˈˌ]/g, '')).filter(Boolean); return p.map((x, i) => stress(x, i === p.length - 1 ? 'ˈ' : 'ˌ')).join(''); }
  word(w: string, before = '', next = '', end = false): string {
    const l = w.toLowerCase(), v = isVowel(next.replace(/[ˈˌ]/g, '')[0]); if (l === 'the') return v ? 'ði' : 'ðə'; if (l === 'a') return w === 'A' && end ? 'ˈA' : 'ɐ'; if (l === 'an') return 'ɐn'; if (l === 'to') return end ? 'tˈu' : v ? 'tʊ' : 'tə'; if (w === 'I') return 'ˌI';
    if (/^[A-Z]{2,}s$/.test(w)) return this.#letters(w.slice(0, -1)) + 'z';
    const caps = w.length > 1 && w === w.toUpperCase() && /^[A-Z]+$/.test(w), exact = this.words.get(w), low = this.#known(w);
    if (exact && !caps) return this.#reading(exact, before, end); if (caps) { if (exact) return exact.split('|')[0]; if (low && w.length > 3) return this.#reading(low, before, end); return this.#letters(w); }
    if (low) return this.#reading(low, before, end); const e = this.#ending(w, before, end); if (e) return e;
    for (let i = l.length - 3; i >= 3; i--) { const a = this.words.get(l.slice(0, i)), b = this.words.get(l.slice(i)); if (a && b) return a.split('|')[0] + b.split('|')[0].replace(/ˈ/, 'ˌ'); } // two known words written as one: healthspan
    return this.british ? guess(w).replace(/O/g, 'Q').replace(/əɹ$/, 'ə').replace(/([ɑɔɜ])ɹ/g, '$1ː') : guess(w);
  }
  /** The whole text as sound signs, with the punctuation that gives the voice its pauses. */
  text(input: string): string {
    const parts = spell(input).match(/[\p{L}]+(?:'[\p{L}]+)*'?|[;:,.!?—…"()]/gu) ?? [], is = (x?: string) => !!x && /\p{L}/u.test(x), out: string[] = new Array(parts.length); let next = '';
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if (!is(p)) { out[i] = p; if (!'"('.includes(p)) next = ''; continue; } out[i] = this.word(p, is(parts[i - 1]) ? parts[i - 1] : '', next, !is(parts[i + 1])); next = out[i]; }
    let s = ''; out.forEach((x, i) => { const p = parts[i], open = p === '(' || (p === '"' && parts.slice(0, i).filter((y) => y === '"').length % 2 === 0); s += is(p) || p === '—' || open ? (s && !/[( “]$/.test(s) ? ' ' : '') + (p === '"' ? '“' : x) : p === '"' ? '”' : x; }); return s.trim();
  }
}
