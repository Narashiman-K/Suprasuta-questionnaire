// The built-in engine: works with no key, no internet and no AI. It finds statements, writes simple questions and compares words.
// It cannot judge understanding, so its marks never prove more than recall (see mastery.ts).
import { contentWords, overlap, sentences, similar, wordsOf } from './text.ts';
import type { NewConcept, NewQuestion } from './types.ts';

const VERB = /\s(is|are|was|were|means|refers to|includes?|offers?|provides?|uses?|serves?|requires?|supports?|enables?|allows?|lets|helps?|facilitates?|causes?|contains?|consists of|accelerates?|can|must|should|will)\s/i;
export function concepts(unit: { id: string; text: string; heading: string }): NewConcept[] {
  const s = sentences(unit.text.replace(/\n• /g, ' ')).filter((x) => wordsOf(x).length >= 5);
  const groups: string[][] = [];
  for (const x of s) (groups.length && groups.at(-1)!.length < 3 ? groups.at(-1)! : (groups.push([]), groups.at(-1)!)).push(x);
  return (groups.length ? groups : [[unit.text]]).map((g) => ({ name: nameFor(g[0], unit.heading), statement: g.join(' '), kind: 'statement', importance: 2, units: [unit.id], flag: null, flagNote: null }));
}
function nameFor(sentence: string, heading: string) {
  const subject = sentence.split(VERB)[0].replace(/^(the|a|an|this|these|it|you|your)\s+/i, '').trim();
  const n = wordsOf(subject).length;
  if (n >= 1 && n <= 7 && subject.length < 60 && !/^(it|you|this|these|they|all|some)$/i.test(subject)) return subject[0].toUpperCase() + subject.slice(1);
  return `${heading ? heading + ': ' : ''}${wordsOf(sentence).slice(0, 6).join(' ')}`.slice(0, 80);
}
export function question(c: { name: string; statement: string }, level: number, otherStatements: string[]): NewQuestion {
  const points = sentences(c.statement).slice(0, 4);
  const base = { level, reference: c.statement, points, hints: [`Think about "${c.name}".`, `The answer has ${points.length} part${points.length > 1 ? 's' : ''}.`, `It involves: ${[...new Set(wordsOf(c.statement).filter((w) => w.length > 6))].slice(0, 3).join(', ') || c.name}.`], options: null as NewQuestion['options'], recommended: 'written' as const };
  if (level === 1) {
    const wrong = otherStatements.map((o) => sentences(o)[0]).filter((o) => o && similar(o, points[0]) < 0.4).slice(0, 3);
    if (wrong.length === 3) return { ...base, prompt: `Which statement does the material make about "${c.name}"?`, recommended: 'mcq', options: [{ text: points[0], correct: true, why: 'This is what the passage says.' }, ...wrong.map((text) => ({ text, correct: false, why: 'The material says this about something else.' }))] };
    return { ...base, prompt: `What does the material state about "${c.name}"?` };
  }
  const prompt = { 2: `What does the material mean by "${c.name}"?`, 3: `Explain "${c.name}" in your own words. Why does it matter?`, 4: `Describe a new situation where "${c.name}" would apply, and how.`, 5: `What follows from this idea: "${c.name}"? Consider causes, effects or trade-offs.`, 6: `When might what the material says about "${c.name}" not hold? Give your reasons.`, 7: `Teach "${c.name}" to someone who has never heard of it.`, 8: `You must make a practical decision involving "${c.name}". What would you do, and why?` }[level]!;
  return { ...base, prompt };
}
export function mark(points: string[], answer: string) {
  return points.map((p, i) => {
    const o = overlap(p, answer);
    return { id: `P${i + 1}`, verdict: o >= 0.5 ? 'shown' as const : o >= 0.25 ? 'partial' as const : 'missing' as const, evidence: [] as string[], note: '' };
  });
}
export const covers = (statement: string, sentence: string) => contentWords(sentence).length < 4 || overlap(sentence, statement) >= 0.34;
