// Spaced repetition with FSRS (ts-fsrs, open source). Replace this file to change the method.
import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs';
const f = fsrs(generatorParameters({ enable_fuzz: false, request_retention: 0.9, enable_short_term: false }));

export function rate(category: string, hints: number, revealed: boolean, felt: number | null): Grade | null {
  if (category === 'insufficient') return revealed ? Rating.Again : null;
  if (revealed || category === 'wrong') return Rating.Again;
  if (category === 'partial' || hints > 1 || felt === 1) return Rating.Hard;
  return category === 'full' && hints === 0 && (felt ?? 0) >= 4 ? Rating.Easy : Rating.Good;
}
export function review(card: string | null, grade: Grade, at = new Date()): { card: string; due: string } {
  const c: Card = card ? JSON.parse(card, (k, v) => (k === 'due' || k === 'last_review') && v ? new Date(v) : v) : createEmptyCard(at);
  const next = f.next(c, at, grade).card;
  return { card: JSON.stringify(next), due: next.due.toISOString() };
}
