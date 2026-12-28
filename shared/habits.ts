// How a habit is going. Pure, so the server, the screens and the tests agree.
export type Habit = { id: string; kind: 'build' | 'break'; name: string; who: string; cue: string; place: string; tiny: string; pair: string; ease: string; reward: string; days: string; remind: string | null; start: string; ended: string | null; log: string[]; edits: { at: string; field: string; old: string; new: string }[] };
const DAY = 86_400_000, utc = (d: string) => Date.parse(d + 'T00:00:00Z');
export const plus = (d: string, n: number) => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);
export const between = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);
/** `days` is seven 0s and 1s, Monday first. */
export const planned = (h: Pick<Habit, 'days' | 'start' | 'ended'>, d: string) => d >= h.start && (!h.ended || d <= h.ended) && h.days[(new Date(utc(d)).getUTCDay() + 6) % 7] === '1';
export function kept(h: Habit, from: string, to: string) { let plan = 0, done = 0; for (let d = from < h.start ? h.start : from; d <= to; d = plus(d, 1)) { const on = h.log.includes(d); if (on) done++; if (planned(h, d) || on) plan++; } return { plan, done, rate: plan ? Math.round((100 * done) / plan) : null }; }
export const MARKS = [10, 30, 66, 100, 200, 365];
export function standing(h: Habit, today: string) {
  const log = [...h.log].sort(), now = kept(h, plus(today, -27), h.log.includes(today) ? today : plus(today, -1)), was = kept(h, plus(today, -55), plus(today, -28)); let back = 0, gap = false, last: string | null = null;
  for (let d = h.start; d < today; d = plus(d, 1)) if (planned(h, d)) { if (log.includes(d)) { if (gap) back++; gap = false; } else gap = true; last = d; }
  const missed = !!last && !log.includes(last) && planned(h, today) && !log.includes(today), total = log.length, next = MARKS.find((m) => m > total) ?? null;
  const age = between(h.start, today), advice = h.ended ? '' : now.plan >= 7 && now.rate! < 50 ? (h.kind === 'build' ? 'It is not fitting your days yet. Make it smaller, or tie it to something that already happens every day.' : 'The pull is still strong. Put more distance between you and it: another room, a blocked site, an empty shelf.') : now.plan >= 14 && now.rate! >= 85 && h.kind === 'build' ? 'This is holding well. You could let it grow a little, or leave it and add nothing. Both are good.' : missed ? 'You missed the last one. Everyone does. The next one is the one that counts.' : age < 7 ? 'The first weeks are for showing up, not for doing a lot.' : '';
  return { now, was, back, missed, total, next, advice };
}
