// Pictures drawn with lines rather than light: exact at any size, like the Suprasuta pattern.
import type { Painter } from './scenes.ts';
export type DrawingId = 'yantra' | 'mandala' | 'ram';
const [Y, W] = [[0.7261455, 0.4689929, 0.2605507, 0.1448628, 0.0355164, -0.1279555, -0.2679747, -0.5075863, -0.7215924], [0.577272, 0.6810858, 0.9654602, 0.3278299, 0.2465988, 0.3395957, 0.9634259, 0.6957961, 0.4822144]];
/** Which height each of the nine triangles points to. The first five point down (Shakti), the last four up (Shiva). The numbers above were solved so that all 24 crossings where three lines meet do so exactly. */
const APEX = [Y[5], Y[8], -1, Y[7], Y[6], Y[1], 1, Y[0], Y[2]];
export const triangles = Y.map((y, i) => ({ y, w: W[i], apex: APEX[i] }));
const TAU = Math.PI * 2, DEV = '"Nirmala UI", "Noto Sans Devanagari", "Kohinoor Devanagari", serif';
type G = CanvasRenderingContext2D;

const sri = (R: number) => { const p = new Path2D(); for (const { y, w, apex } of triangles) { p.moveTo(-w * R, -y * R); p.lineTo(w * R, -y * R); p.lineTo(0, -apex * R); p.closePath(); } return p; };
const circles = (...rs: number[]) => { const p = new Path2D(); for (const r of rs) { p.moveTo(r, 0); p.arc(0, 0, r, 0, TAU); } return p; };
/** The square with four gates. Each further line keeps the same distance all the way round. */
function gates(H: number, lines: number, gap: number) {
  const side = [[-H, -H], [-0.33 * H, -H], [-0.33 * H, -1.1 * H], [-0.54 * H, -1.1 * H], [-0.54 * H, -1.26 * H], [0.54 * H, -1.26 * H], [0.54 * H, -1.1 * H], [0.33 * H, -1.1 * H], [0.33 * H, -H]], pts: number[][] = [], p = new Path2D();
  for (let k = 0; k < 4; k++) for (const [x, y] of side) { const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k]; pts.push([x * c - y * s, x * s + y * c]); }
  for (let l = 0; l < lines; l++) { pts.forEach((q, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length], n = (u: number[], v: number[]) => { const d = Math.hypot(v[0] - u[0], v[1] - u[1]); return [-(v[1] - u[1]) / d, (v[0] - u[0]) / d]; }, m = n(a, q), o = n(q, b), x = q[0] + (m[0] + o[0]) * gap * l, y = q[1] + (m[1] + o[1]) * gap * l; i ? p.lineTo(x, y) : p.moveTo(x, y); }); p.closePath(); }
  return p;
}
/** One lotus petal pointing up, between two distances from the centre. */
function petal(n: number, r0: number, r1: number, fat = 1, rise = 0) { const w = r0 * Math.tan(Math.PI / n) * fat, h = r1 - r0, p = new Path2D(), b = r0 + rise; p.moveTo(-w, -b); const tip = w > h ? 0.46 : 0.24, lean = w > h ? 0.22 : 0.42; p.bezierCurveTo(-w * 1.18, -(r0 + h * 0.62), -w * lean, -(r1 - h * tip), 0, -r1); p.bezierCurveTo(w * lean, -(r1 - h * tip), w * 1.18, -(r0 + h * 0.62), w, -b); return p; }
const around = (n: number, one: Path2D, off = 0) => { const p = new Path2D(); for (let k = 0; k < n; k++) p.addPath(one, new DOMMatrix().rotateSelf(((k + off) / n) * 360)); return p; };
/** A petal with an ornament inside: smaller petals, a fan of lines, beads and two curls. */
function ornate(n: number, r0: number, r1: number) {
  const h = r1 - r0, w = r0 * Math.tan(Math.PI / n), p = new Path2D(); p.addPath(petal(n, r0, r1)); p.addPath(petal(n, r0, r1 - h * 0.09, 0.86)); p.addPath(petal(n, r0, r0 + h * 0.6, 0.55));
  for (let k = -3; k <= 3; k++) { const a = k * 0.27, l = h * (0.36 - Math.abs(k) * 0.035); p.moveTo(0, -(r0 + h * 0.04)); p.quadraticCurveTo(Math.sin(a) * l * 0.4, -(r0 + h * 0.04 + l * 0.6), Math.sin(a) * l, -(r0 + h * 0.04 + Math.cos(a) * l)); const x = Math.sin(a) * l * 1.12, y = -(r0 + h * 0.04 + Math.cos(a) * l * 1.12); p.moveTo(x + h * 0.014, y); p.arc(x, y, h * 0.014, 0, TAU); }
  for (let k = 0; k < 4; k++) { const y = -(r0 + h * (0.67 + k * 0.055)), q = h * (0.021 - k * 0.0035); p.moveTo(q, y); p.arc(0, y, q, 0, TAU); }
  for (const s of [-1, 1]) { p.moveTo(s * w * 0.7, -(r0 + h * 0.2)); p.bezierCurveTo(s * w * 0.78, -(r0 + h * 0.5), s * w * 0.36, -(r0 + h * 0.66), s * w * 0.3, -(r0 + h * 0.5)); p.bezierCurveTo(s * w * 0.3, -(r0 + h * 0.42), s * w * 0.48, -(r0 + h * 0.43), s * w * 0.44, -(r0 + h * 0.51)); }
  return p;
}
/** Dust in a few slow rings. Always the same sky, so a saved picture matches the moving one. */
function dust(reach: number, count: number, from = 40) { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; return Array.from({ length: 5 }, (_, i) => { const p = new Path2D(); for (let k = 0; k < count / 5; k++) { const a = rnd() * TAU, r = from + (reach - from) * Math.sqrt(rnd()), q = 0.35 + rnd() ** 4 * 1.5; p.moveTo(Math.cos(a) * r + q, Math.sin(a) * r); p.arc(Math.cos(a) * r, Math.sin(a) * r, q, 0, TAU); } return { p, speed: (i % 2 ? -1 : 1) * (0.006 + i * 0.003), alpha: 0.28 + i * 0.14 }; }); }
/** Lines that seem to give off light: a wide faint stroke under a narrow bright one. */
function glow(g: G, p: Path2D, hue: string, core: string, w: number, a = 1) { const was = g.globalCompositeOperation, k = g.globalAlpha; g.globalCompositeOperation = 'lighter'; g.strokeStyle = hue; g.lineJoin = 'round'; for (const [m, o] of [[9, 0.05], [5, 0.09], [2.6, 0.2]]) { g.lineWidth = w * m; g.globalAlpha = k * o * a; g.stroke(p); } g.globalAlpha = k * a; g.strokeStyle = core; g.lineWidth = w; g.stroke(p); g.globalCompositeOperation = was; g.globalAlpha = k; }
const split = (t: string) => ('Segmenter' in Intl ? [...new Intl.Segmenter('hi', { granularity: 'grapheme' }).segment(t)].map((x) => x.segment) : [t]).reduce<string[]>((o, x) => { if (o.length && /\u094d$/.test(o[o.length - 1])) o[o.length - 1] += x; else o.push(x); return o; }, []); // joined letters must stay together
/** Words written round a circle, spread evenly. */
function written(g: G, text: string, r: number, size: number) { g.font = `600 ${size}px ${DEV}`; const times = Math.max(1, Math.floor((TAU * r) / split(text + ' ').reduce((a, x) => a + g.measureText(x).width, 0))); g.textAlign = 'center'; g.textBaseline = 'middle'; const parts = split((text + ' ').repeat(times)), ws = parts.map((x) => g.measureText(x).width), k = TAU / ws.reduce((a, b) => a + b, 0); let a = 0; return parts.map((x, i) => { const at = a + (ws[i] * k) / 2; a += ws[i] * k; return [x, at] as [string, number]; }).filter(([x]) => x.trim()).map(([x, at]) => ({ x, at, r })); }

/** Something drawn once at the screen's own sharpness, then only turned. `box` is x, y, width and height in the picture's units. */
type Stamp = { c: HTMLCanvasElement; box: [number, number, number, number] };
function stamp(unit: number, box: [number, number, number, number], paint: (g: G) => void): Stamp { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(box[2] * unit)); c.height = Math.max(1, Math.ceil(box[3] * unit)); const g = c.getContext('2d')!; g.scale(c.width / box[2], c.height / box[3]); g.translate(-box[0], -box[1]); paint(g); return { c, box }; }
const press = (g: G, s: Stamp) => g.drawImage(s.c, ...s.box), wheel = (r: number): [number, number, number, number] => [-r, -r, r * 2, r * 2];
/** One petal of a ring, with room around it for its glow. */
const petalBox = (n: number, r0: number, r1: number): [number, number, number, number] => { const w = r0 * Math.tan(Math.PI / n) * 1.25 + 8; return [-w, -r1 - 8, w * 2, r1 - r0 * Math.cos(Math.PI / n) + 16]; };
const ringOf = (g: G, s: Stamp, n: number, turn: number) => { g.save(); g.rotate(turn); for (let k = 0; k < n; k++) { press(g, s); g.rotate(TAU / n); } g.restore(); };

type Draw = (g: G, t: number, breath: number, reach: number, unit: number, spin: Spin) => void;
/** How far something has turned: its speed, the time, and after which part of a full turn it looks the same. */
export type Spin = (speed: number, t: number, parts: number) => number;
const MAKE: Record<DrawingId, (g: G, reach: number, unit: number) => Draw> = {
  yantra: (g, reach, unit) => {
    const H = 268, frame = gates(H, 3, 5), rings = circles(H * 0.965, H * 0.945, H * 0.85, H * 0.835), p16 = new Path2D(), p8 = new Path2D(), heart = circles(143, 139.5), nine = sri(138), sky = dust(reach, 1500), far: { p: Stamp; s: number; off: number }[] = [];
    p16.addPath(around(16, petal(16, 186, 223))); p16.addPath(around(16, petal(16, 187, 216, 0.8))); p8.addPath(around(8, petal(8, 145, 184, 0.96))); p8.addPath(around(8, petal(8, 146, 176, 0.76))); const words = written(g, 'ॐ श्री महालक्ष्म्यै नमः ॥', H * 0.897, 15), mid = circles(186);
    for (let r = 372, i = 0; r < reach * 1.05; r *= 1.22, i++) { const one = petal(24, r, r * 1.2); one.addPath(petal(24, r * 1.01, r * 1.15, 0.7)); far.push({ p: stamp(unit, petalBox(24, r, r * 1.2), (g) => glow(g, one, '#c96a10', '#b8691c', 0.9, 0.42)), s: (i % 2 ? -1 : 1) * 0.012, off: (i % 2) * (TAU / 48) }); }
    const outer = stamp(unit, wheel(230), (g) => glow(g, p16, '#ff9320', '#ffcf73', 1.2)), within = stamp(unit, wheel(190), (g) => glow(g, p8, '#ff9320', '#ffcf73', 1.2)), mantra = stamp(unit, wheel(H * 0.95), (g) => { g.font = `600 15px ${DEV}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f2bd5c'; for (const l of words) { g.save(); g.rotate(l.at); g.fillText(l.x, 0, -l.r + 1); g.restore(); } });
    return (g, t, b, reach, _unit, spin) => {
      const back = g.createRadialGradient(0, 0, 0, 0, 0, reach); back.addColorStop(0, '#2a1204'); back.addColorStop(0.35, '#140803'); back.addColorStop(1, '#040203'); g.fillStyle = back; g.fillRect(-reach, -reach, reach * 2, reach * 2);
      const turn = (a: number, f: () => void) => { g.save(); g.rotate(a); f(); g.restore(); }; for (const d of sky) turn(spin(d.speed, t, 1), () => { g.fillStyle = '#ffb04a'; g.globalAlpha = d.alpha; g.fill(d.p); g.globalAlpha = 1; });
      for (const f of far) ringOf(g, f.p, 24, spin(f.s, t, 24) + f.off); g.fillStyle = 'rgba(8,4,2,.72)'; g.fill(circles(H * 0.965)); const s = 0.82 + 0.18 * b;
      glow(g, frame, '#ff8a10', '#ffc45a', 1.3, s); glow(g, rings, '#ff8a10', '#e9a742', 1, s); turn(spin(0.02, t, words.filter((x) => x.x === words[0].x).length), () => press(g, mantra));
      g.globalAlpha = s; turn(spin(-0.022, t, 8), () => press(g, outer)); g.globalAlpha = 1; glow(g, mid, '#ff8a10', '#e9a742', 0.9, s); g.globalAlpha = s; turn(spin(0.03, t, 8), () => press(g, within)); g.globalAlpha = 1; glow(g, heart, '#ff8a10', '#ffc45a', 1.1, s);
      const light = g.createRadialGradient(0, 0, 0, 0, 0, 138); light.addColorStop(0, `rgba(255,150,40,${0.22 + 0.16 * b})`); light.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = light; g.fill(circles(138)); glow(g, nine, '#ff9a1c', '#ffe08a', 1.5, 0.88 + 0.12 * b);
      const dot = g.createRadialGradient(0, -1, 0, 0, -1, 13); dot.addColorStop(0, '#fff6dc'); dot.addColorStop(0.24, '#ffd36a'); dot.addColorStop(1, 'rgba(255,150,30,0)'); g.fillStyle = dot; g.beginPath(); g.arc(0, -1, 13, 0, TAU); g.fill();
    };
  },
  mandala: (_g, reach, unit) => {
    const foil = (g: G, y0: number, y1: number) => { const f = g.createLinearGradient(-40, y0, 40, y1); for (const [k, c] of [[0, '#ffe9ad'], [0.3, '#d3a44b'], [0.55, '#f3d68b'], [0.8, '#b5842f'], [1, '#e8c573']] as [number, string][]) f.addColorStop(k, c); return f; };
    const layers: { p: Stamp; s: number; off: number }[] = []; for (let r = 252, i = 0; r < reach * 1.06; r *= 1.17, i++) { const shade = Math.min(1, r / reach), mix = (a: number, b: number) => Math.round(a + (b - a) * shade); layers.push({ p: stamp(unit, petalBox(24, r, r * 1.33), (g) => { g.fillStyle = `rgb(${mix(17, 6)},${mix(27, 11)},${mix(76, 38)})`; g.fill(petal(24, r, r * 1.33)); g.strokeStyle = foil(g, -r * 1.33, -r); g.lineJoin = g.lineCap = 'round'; g.lineWidth = Math.min(2.4, 0.85 + i * 0.12); g.stroke(ornate(24, r, r * 1.33)); }), s: (i % 2 ? -1 : 1) * (0.022 - Math.min(i, 5) * 0.002), off: (i % 2) * (TAU / 48) }); }
    const H = 156, square = gates(H, 2, 4), hoops = circles(254, 250, 226), inner = circles(150, 146, 118, 115), p16 = around(16, ornate(16, 118, 146)), corner = around(48, petal(48, 227, 249)), nine = sri(112), plate = circles(254), rim = stamp(unit, wheel(256), (g) => { g.strokeStyle = foil(g, -250, 250); g.lineWidth = 0.9; g.stroke(corner); }), lotus = stamp(unit, wheel(152), (g) => { g.strokeStyle = foil(g, -150, 150); g.lineWidth = 0.7; g.stroke(p16); });
    return (g, t, b, reach, _unit, spin) => {
      const back = g.createRadialGradient(0, 0, 0, 0, 0, reach); back.addColorStop(0, '#16235a'); back.addColorStop(0.5, '#0b1338'); back.addColorStop(1, '#050920'); g.fillStyle = back; g.fillRect(-reach, -reach, reach * 2, reach * 2);
      const gold = g.createLinearGradient(-300, -reach, 260, reach); for (const [k, c] of [[0, '#b98a35'], [0.28, '#f3d68b'], [0.46, '#c99a42'], [0.6, '#ffe9ad'], [0.78, '#b5842f'], [1, '#e8c573']] as [number, string][]) gold.addColorStop(k, c); g.strokeStyle = gold; g.lineJoin = 'round'; g.lineCap = 'round';
      const turn = (a: number, f: () => void) => { g.save(); g.rotate(a); f(); g.restore(); }, z = 0.86 + 0.14 * b; for (let i = layers.length - 1; i >= 0; i--) { const l = layers[i]; g.globalAlpha = 1; ringOf(g, l.p, 24, spin(l.s, t, 24) + l.off); }
      g.fillStyle = '#0d1744'; g.fill(plate); g.globalAlpha = z; g.lineWidth = 1.5; g.stroke(hoops); turn(spin(0.02, t, 48), () => press(g, rim)); g.lineWidth = 1.3; g.stroke(square); g.fillStyle = '#0d1744'; g.fill(circles(150)); g.stroke(inner); turn(spin(-0.026, t, 16), () => press(g, lotus));
      const light = g.createRadialGradient(0, 0, 0, 0, 0, 115); light.addColorStop(0, `rgba(255,214,120,${0.16 + 0.14 * b})`); light.addColorStop(1, 'rgba(255,214,120,0)'); g.fillStyle = light; g.fill(circles(115)); g.globalAlpha = 1; g.lineWidth = 1.35; g.stroke(nine); g.fillStyle = '#ffe9ad'; g.beginPath(); g.arc(0, -1, 2.6 + 0.6 * b, 0, TAU); g.fill();
    };
  },
  ram: (_g, reach, unit) => {
    const word = 'श्री राम', rows: { r: number; c: HTMLCanvasElement; w: number; h: number; band: number }[] = []; let r = 96; for (let i = 0; r < reach * 1.08; i++) {
      const size = r * 0.112, c = document.createElement('canvas'), x = c.getContext('2d')!, px = Math.max(6, size * unit); x.font = `700 ${px}px ${DEV}`; const w = Math.ceil(x.measureText(word).width + px * 1.6), h = Math.ceil(px * 2.6); c.width = w; c.height = h; x.font = `700 ${px}px ${DEV}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.shadowColor = '#ff6a00'; x.shadowBlur = px * 0.5; x.fillStyle = '#ff7d12'; x.fillText(word, w / 2, h / 2); x.shadowBlur = 0; x.fillStyle = '#ff9a2e'; x.fillText(word, w / 2, h / 2); rows.push({ r, c, w: w / unit, h: h / unit, band: Math.floor(i / 4) }); r *= i % 4 === 3 ? 1.36 : 1.155; }
    return (g, t, b, reach, _unit, spin) => {
      g.fillStyle = '#040202'; g.fillRect(-reach, -reach, reach * 2, reach * 2); for (const l of rows) { g.save(); g.rotate(spin((l.band % 2 ? -1 : 1) * (0.05 - Math.min(l.band, 3) * 0.008), t, 16) + (l.band % 2) * (TAU / 32)); g.globalAlpha = (0.8 + 0.2 * b) * (l.band === 0 ? 1 : 0.92); for (let k = 0; k < 16; k++) { g.drawImage(l.c, -l.w / 2, -l.r - l.h / 2, l.w, l.h); g.rotate(TAU / 16); } g.restore(); }
      g.globalAlpha = 1; const d = g.createRadialGradient(0, 0, 0, 0, 0, 80); d.addColorStop(0, `rgba(255,140,30,${0.2 + 0.16 * b})`); d.addColorStop(1, 'rgba(255,120,10,0)'); g.fillStyle = d; g.beginPath(); g.arc(0, 0, 80, 0, TAU); g.fill(); g.font = `600 58px ${DEV}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffb04a'; g.fillText('ॐ', 0, 5);
    };
  },
};
export function drawing(cv: HTMLCanvasElement, id: DrawingId, spin: Spin = (v, t) => v * t): Painter {
  const g = cv.getContext('2d')!; let w = 0, h = 0, unit = 1, reach = 1, f: Draw | null = null;
  return { stop() {}, draw(t, breath) {
    if (!f || cv.width !== w || cv.height !== h) { w = cv.width; h = cv.height; unit = Math.min(w, h) / 720; reach = Math.hypot(w, h) / 2 / unit / 0.97; g.setTransform(1, 0, 0, 1, 0, 0); f = MAKE[id](g, reach, unit); }
    const z = unit * (0.97 + breath * 0.03); g.setTransform(z, 0, 0, z, w / 2, h / 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; f(g, t, breath, reach, unit, spin);
  } };
}
