// The pictures with speeds that bring them back to where they began, so a film of them can go round without a seam. What cannot come back exactly (dust, clouds) melts from the end into the beginning.
import { painter, type Painter, type SceneId } from '../../web/src/scenes.ts';
import { PATTERN_LOOP, patternPainter } from './rings.ts';
const P = Math.PI * 2, MELT = 5, LONG: { [id: string]: number } = { orbit: 60, tunnel: 60, galaxy: 60 };
/** How many seconds pass until a picture is back where it began. */
export const loopOf = (id: string) => LONG[id] || PATTERN_LOOP, breathAt = (t: number) => (1 - Math.cos((t / 10) * P)) / 2;
const n = (x: number) => x.toFixed(7);
/** In each picture: what is replaced, and by what. T is the time in seconds, P a full turn, L the length of the film. Slow changes of shape sway there and back. */
const SPEEDS: { [id: string]: (L: number) => [string, string][] } = {
  orbit: (L) => [['k * T * .045', `k * T * ${n(Math.PI / L)}`], ['sin(T * .09 + j)', `sin(T * ${n(P / L)} + j)`], ['sin(T * .05 + j', `sin(T * ${n(P / L)} + j`]],
  ember: () => [['fract(T / 40. +', 'fract(T / 30. +'], ['a + T * .06 +', 'a + (t - .5) * 1.8 +']],
  tunnel: (L) => [['T * .16', 'T * .15'], ['T * .03', `.5 * sin(T * ${n(P / L)})`], ['floor(v))', 'mod(floor(v), 9.))'], ['sin(T * .22', `sin(T * ${n((2 * P) / L)}`]],
  gate: (L) => [['fract(T / 34. +', 'fract(T / 30. +'], ['a - T * .07 -', 'a - (t - .5) * 2.1 -'], ['T * (.05 + .06 * q)', `T * floor((.05 + .06 * q) * ${L}. + .5) / ${L}.`]],
  lotus: (L) => [['T * (.016 + .003 * max(fi, 0.))', `T * floor(${L}. * (.016 + .003 * max(fi, 0.)) * n / P + .5) * P / n / ${L}.`]],
  galaxy: (L) => [['T * .035', `T * ${n(Math.PI / L)}`]],
  glass: (L) => [['a + T * .02', `a + T * ${n(P / 12 / L)}`], ['t = T * .035', `t = ${n((0.035 * L) / P)} * sin(T * ${n(P / L)})`]],
  aurora: (L) => [['a * 5. + T * .1 ', `a * 5. + T * ${n(P / L)} `], ['T * .012', `${n((0.012 * L) / P)} * sin(T * ${n(P / L)})`], ['T * .035', `.43 + ${n((0.035 * L) / P)} * sin(T * ${n(P / L)})`], ['T * .07 ', `.43 + ${n((0.07 * L) / P)} * sin(T * ${n(P / L)}) `]],
  ripples: (L) => [['T * (i == 0 ? 1.25 : .9)', `T * (i == 0 ? ${n((Math.round((1.25 * L) / P) * P) / L)} : ${n((Math.round((0.9 * L) / P) * P) / L)})`]],
};
export const edit = (id: string) => (text: string) => { for (const [a, b] of SPEEDS[id] ? SPEEDS[id](loopOf(id)) : []) { if (text.split(a).length !== 2) throw new Error(`The picture ${id} has changed: ${a}`); text = text.split(a).join(b); } return text; };
const spin = (v: number, t: number, parts: number) => (parts < 2 ? v * t : ((Math.round((v * PATTERN_LOOP * parts) / P) || Math.sign(v)) * P * t) / parts / PATTERN_LOOP);
/** One picture that can be asked for any moment of its film. */
export function loopPainter(cv: HTMLCanvasElement, id: string, keep = false): Painter | null { return id === 'pattern' ? patternPainter(cv) : painter(cv, id as SceneId, keep, { edit: edit(id), spin }); }
/** Draws frame by frame onto `g`; the last seconds melt into the first. */
export function filmFrame(cv: HTMLCanvasElement, p: Painter, g: CanvasRenderingContext2D, id: string, t: number) { const L = loopOf(id); g.globalAlpha = 1; p.draw(t, breathAt(t)); g.drawImage(cv, 0, 0); if (t > L - MELT) { const x = (t - L + MELT) / MELT; g.globalAlpha = x * x * (3 - 2 * x); p.draw(t - L, breathAt(t)); g.drawImage(cv, 0, 0); } }
const ease = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (6 * x - 15) + 10); };
/** The picture on its way into the dark: 0 is the whole picture, 1 is black. First the edge darkens to a circle, then the circle shrinks to a point in the middle. Backwards it opens. */
export function gather(k: CanvasRenderingContext2D, c: HTMLCanvasElement, p: number) { const W = c.width, H = c.height, s = 1 - ease((p - 0.22) / 0.78), D = Math.sqrt(W * W + H * H) / 2, x = ease(p / 0.42), r = (D * 1.7 * (1 - x) + (H / 2) * 0.99 * x) * s; k.globalAlpha = 1; k.fillStyle = '#000'; k.fillRect(0, 0, W, H); if (p >= 1 || r < 2) return; k.imageSmoothingQuality = 'high'; k.drawImage(c, (W / 2) * (1 - s), (H / 2) * (1 - s), W * s, H * s); if (p <= 0) return; const q = k.createRadialGradient(W / 2, H / 2, r * 0.62, W / 2, H / 2, r); for (let i = 0; i <= 8; i++) q.addColorStop(i / 8, `rgba(0,0,0,${ease(i / 8).toFixed(3)})`); k.fillStyle = q; k.fillRect(0, 0, W, H); const last = ease((p - 0.86) / 0.14); if (last > 0) { k.fillStyle = `rgba(0,0,0,${last})`; k.fillRect(0, 0, W, H); } }
