export const LEVELS: Record<number, { name: string; ask: string }> = {
  1: { name: 'Recall', ask: 'recall a specific fact stated in the material' },
  2: { name: 'Meaning', ask: 'show what the idea means, not just its name' },
  3: { name: 'Explain', ask: 'explain how or why, in the learner\'s own words' },
  4: { name: 'Apply', ask: 'use the idea in a new, concrete situation not described in the material' },
  5: { name: 'Analyse', ask: 'compare, contrast, or reason about causes, consequences or trade-offs' },
  6: { name: 'Question', ask: 'examine an assumption or limit of the idea and give a reasoned view' },
  7: { name: 'Teach', ask: 'teach the idea to a complete beginner, with an example' },
  8: { name: 'Scenario', ask: 'decide what to do in a realistic practical scenario and justify it' },
};
export type Difficulty = 'beginner' | 'intermediate' | 'advanced' | 'adaptive' | 'examination';
export const DIFFICULTIES: Difficulty[] = ['beginner', 'intermediate', 'advanced', 'adaptive', 'examination'];
// Which question levels a difficulty uses. Adaptive climbs from what the learner has already shown for that concept.
export function levelsFor(d: Difficulty, depth = 0): number[] {
  if (d === 'beginner') return [1, 2];
  if (d === 'intermediate') return [2, 3, 4];
  if (d === 'advanced') return [5, 6, 8];
  if (d === 'examination') return [1, 2, 3, 4, 5, 6, 7, 8];
  return depth >= 4 ? [5, 7, 8] : depth >= 3 ? [4, 5] : [1, 3, 4];
}
// Default weights from the brief: correctness 40, coverage 25, reasoning 20, clarity 10, application 5.
// A dimension the question does not ask for is left out and the rest are rebalanced. Clarity never counts on factual recall.
export type Weights = { correctness: number; coverage: number; reasoning: number; clarity: number; application: number };
export const WEIGHTS: Weights = { correctness: 40, coverage: 25, reasoning: 20, clarity: 10, application: 5 };
export function weightsFor(level: number, base: Weights = WEIGHTS): Weights {
  const w = { ...base };
  if (level <= 2) { w.reasoning = 0; w.clarity = 0; }
  if (level === 4 || level === 8) w.application = Math.max(w.application, 20); else w.application = 0;
  return w;
}
