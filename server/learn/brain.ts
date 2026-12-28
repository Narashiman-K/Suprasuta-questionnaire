// What the brain training section may store. Everything is typed by the learner and stays in the local database.
import { z } from 'zod';
import { CATALOGUE } from '../../shared/catalogue.ts';
export const DRILL_KINDS: [string, ...string[]] = ['breath', 'watch', 'hold', 'settle', 'gaze', 'pause', 'scan', 'words', 'names', 'numbers', 'missing', 'grid', ...CATALOGUE.map((c) => c.id)];
const line = (n: number, min = 1) => z.string().trim().min(min).max(n), opt = (n: number) => z.string().trim().max(n).default(''), day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const BrainIn = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('picture'), data: z.object({ cue: line(300), answer: line(2000), picture: line(2000), uses: z.array(z.number().int().min(0).max(6)).max(7).default([]) }) }),
  z.object({ kind: z.literal('route'), data: z.object({ name: line(120), stops: z.array(z.object({ place: line(120), item: line(300), picture: opt(600) })).min(3).max(20) }) }),
  z.object({ kind: z.literal('wish'), data: z.object({ wish: line(300), best: opt(500), obstacle: line(300), then: line(300) }) }),
  z.object({ kind: z.literal('balance'), data: z.object({ day, done: z.array(z.number().int().min(0).max(6)).max(7) }) }),
  z.object({ kind: z.literal('note'), data: z.object({ day, prompt: line(400), text: line(4000) }) }),
  z.object({ kind: z.literal('intent'), data: z.object({ text: line(200) }) }),
]);
