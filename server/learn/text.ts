export const wordsOf = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const STOP = new Set('a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those they them their there which who whom whose what when where why how do does did can could will would should may might must have has had not no yes than then so such into over under about also any all each some more most other your you we our us i he she his her use used using one two via per'.split(' '));
export const stem = (w: string) => (w.length > 4 ? w.replace(/(ations?|ingly|edly|ments?|ings?|ed|es|ies|s|ly)$/, '') || w : w);
export const contentWords = (t: string) => wordsOf(t).filter((w) => !STOP.has(w) && w.length > 1).map(stem);
export function overlap(part: string, whole: string) { const w = new Set(contentWords(whole)), p = [...new Set(contentWords(part))]; return p.length ? p.filter((x) => w.has(x)).length / p.length : 0; }
export function similar(a: string, b: string) { const x = new Set(contentWords(a)), y = new Set(contentWords(b)); const i = [...x].filter((w) => y.has(w)).length; return i / (x.size + y.size - i || 1); }
export const sentences = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
// Book and learner text is always wrapped as data. Anything that looks like our own wrapper is removed so it cannot close the wrapper early.
export const asData = (t: string) => t.replace(/<\/?\s*(source|answer|question|instructions|system|points|concept|learner|style|number_of_questions|situation|ideas|objectives)[^>]*>/gi, ' ').trim();
// Share of the answer's 5-word phrases that also appear in the book: high means copied, not explained.
export function copied(answer: string, source: string, n = 5) {
  const sh = (w: string[]) => w.length < n ? [] : Array.from({ length: w.length - n + 1 }, (_, i) => w.slice(i, i + n).join(' '));
  const s = new Set(sh(wordsOf(source))), a = sh(wordsOf(answer));
  return a.length ? a.filter((x) => s.has(x)).length / a.length : 0;
}
export const numbers = (t: string) => t.match(/\d+(?:[.,]\d+)*/g) ?? [];
