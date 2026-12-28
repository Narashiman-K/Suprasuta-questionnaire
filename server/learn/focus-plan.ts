// How long the next focus session should be. It grows only from sessions that went well, and shrinks without blame.
export type Past = { planned: number; active: number; concentration: number | null; distractions: number; ended: boolean };
export function nextLength(list: Past[], start = 10): { minutes: number; why: string } {
  const last = list.at(-1); // oldest first
  if (!last) return { minutes: start, why: 'A short first session. The aim is to finish it, not to impress anyone.' };
  const share = last.active / (last.planned * 60), hard = share < 0.6 || (last.concentration ?? 3) <= 2;
  if (hard) return { minutes: Math.max(5, last.planned - 5), why: 'A little shorter than last time, so that it feels possible. Finishing matters more than length.' };
  if (share >= 0.9 && (last.concentration ?? 0) >= 3 && last.distractions <= 3) return last.planned >= 45 ? { minutes: Math.min(last.planned, 60), why: 'You are holding long sessions. There is no need to go further; take a real break afterwards.' } : { minutes: last.planned + 5, why: 'Last time went well, so this adds five minutes.' };
  return { minutes: last.planned, why: 'The same length again, until it feels settled.' };
}
