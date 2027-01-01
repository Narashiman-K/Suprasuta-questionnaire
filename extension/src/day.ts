// The to-do list and the habits. Pure, so the window and the tests agree.
import { between, plus } from '../../shared/habits.ts';
export type Task = { id: string; title: string; star: boolean; at: number; done: number | null };
/** `log` holds the days it was done, or, for something to stop, the days it was left alone. */
export type Habit = { id: string; name: string; stop: boolean; start: string; log: string[] };
export const DONE = 50, MOST = 500, HABITS = 30, two = (n: number) => String(n).padStart(2, '0');
/** The day by the clock on the wall, not in London. */
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max), id = () => crypto.randomUUID();
export function add(tasks: Task[], title: string, now = Date.now()): Task[] { const t = clean(title, 300); if (!t) return tasks; if (tasks.filter((x) => !x.done).length >= MOST) throw new Error('The list is full. Finish or remove something first.'); return [...tasks, { id: id(), title: t, star: false, at: now, done: null }]; }
/** Starred ones first, then in the order they were written. */
export const open = (tasks: Task[]) => tasks.filter((t) => !t.done).sort((a, b) => Number(b.star) - Number(a.star) || a.at - b.at);
export const finished = (tasks: Task[]) => tasks.filter((t) => t.done).sort((a, b) => b.done! - a.done!);
/** Only the newest finished ones are kept, so the list never grows without end. */
export function set(tasks: Task[], which: string, x: Partial<Pick<Task, 'title' | 'star' | 'done'>>): Task[] { const title = x.title === undefined ? undefined : clean(x.title, 300), all = tasks.map((t) => (t.id === which ? { ...t, ...x, title: title || t.title } : t)), old = new Set(finished(all).slice(DONE).map((t) => t.id)); return all.filter((t) => !old.has(t.id)); }
export function begin(habits: Habit[], name: string, stop: boolean, today = dayOf()): Habit[] { const n = clean(name, 120); if (!n) return habits; if (habits.length >= HABITS) throw new Error('Thirty habits are plenty. Remove one first.'); return [...habits, { id: id(), name: n, stop, start: today, log: [] }]; }
/** The last seven days, today last. */
export const week = (today = dayOf()) => Array.from({ length: 7 }, (_, i) => plus(today, i - 6));
export const mark = (habits: Habit[], which: string, day: string, on: boolean) => habits.map((h) => (h.id === which ? { ...h, start: day < h.start ? day : h.start, log: on ? [...new Set([...h.log, day])].sort() : h.log.filter((d) => d !== day) } : h));
/** One honest sentence. It counts what was done and never threatens with a broken chain. */
export function how(h: Habit, today = dayOf()): string {
  const n = h.log.length, y = plus(today, -1), on = h.log.includes(today), missed = h.start < y && !on && !h.log.includes(y) && n > 0; let run = 0; for (let d = on ? today : y; h.log.includes(d); d = plus(d, -1)) run++;
  return missed ? `${n} ${n === 1 ? 'time' : 'times'} so far. Everyone misses a day. The next one is the one that counts.` : run > 1 ? `${run} days in a row, ${n} in all.` : n ? `${n} ${n === 1 ? 'time' : 'times'} so far.` : between(h.start, today) < 1 ? (h.stop ? 'Tick every day you stay away from it.' : 'Begin today, as small as you like.') : h.stop ? 'Put more distance between you and it: another room, another bag, a closed site.' : 'Make it smaller, until you can do it today.';
}
