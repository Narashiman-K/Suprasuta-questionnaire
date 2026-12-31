import type { Remind } from './keep.ts';
/** Whether a reminder is welcome at this hour. A time over midnight works too, and equal hours mean the whole day. */
export const welcome = (r: Pick<Remind, 'from' | 'to'>, hour: number) => r.from === r.to || (r.from < r.to ? hour >= r.from && hour < r.to : hour >= r.from || hour < r.to);
export const EVERY = [0, 30, 45, 60, 90, 120], EYES = [0, 20, 30, 40];
