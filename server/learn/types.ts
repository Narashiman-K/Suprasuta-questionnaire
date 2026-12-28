export type NewConcept = { name: string; statement: string; kind: string; importance: number; units: string[]; flag: 'outdated' | 'doubtful' | null; flagNote: string | null };
export type Option = { text: string; correct: boolean; why: string };
export type NewQuestion = { level: number; prompt: string; reference: string; points: string[]; hints: string[]; options: Option[] | null; recommended: 'written' | 'mcq' };
export type Verdict = 'shown' | 'partial' | 'missing' | 'wrong' | 'not_counted';
export type MarkedPoint = { id: string; text: string; verdict: Verdict; evidence: string[]; note: string };
export type Marking = {
  score: number | null; category: 'full' | 'mostly' | 'partial' | 'wrong' | 'insufficient'; certainty: 'high' | 'medium' | 'low';
  points: MarkedPoint[]; misconceptions: string[]; strength: string; improve: string; parts: Record<string, number>; copied: boolean; bookNote: string | null; by: string; switched: string | null; notice: string | null;
};
