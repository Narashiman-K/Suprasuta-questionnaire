// The Suprasuta pattern for a TV. Each ring is drawn once and then only turned by the screen's own hardware, so it stays smooth on a slow TV. Same shapes, colours and speeds as in the app (web/src/settle.tsx).
const HUES = ['#f0954a', '#e6b450', '#9c8cf0', '#f0954a', '#5fc7c3', '#e6b450', '#9c8cf0'], EDGE = [54, 92, 128, 168, 206, 250, 300, 360], COUNT = [16, 24, 20, 36, 28, 48, 40], TAU = Math.PI * 2, SLOWEST = 0.018;
type G = CanvasRenderingContext2D;
function ring(g: G, i: number, inner: number, outer: number) {
  const mid = (inner + outer) / 2, w = outer - inner, n = COUNT[i] ?? Math.round((TAU * mid) / (w * [0.75, 1, 0.8, 1][i % 4]) / 4) * 4, q = w * 0.27; g.globalAlpha = Math.max(0.34, 0.95 - i * 0.09) * 0.94; g.strokeStyle = g.fillStyle = HUES[i % 7]; g.lineWidth = 1.6;
  for (const r of [inner + 3, outer - 3]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
  for (let k = 0; k < n; k++) { g.save(); g.rotate((k / n) * TAU); g.translate(0, -mid); g.beginPath();
    if (i % 4 === 0) { g.moveTo(0, -q); g.quadraticCurveTo(q, 0, 0, q); g.quadraticCurveTo(-q, 0, 0, -q); g.stroke(); g.beginPath(); g.arc(0, 0, 2, 0, 7); g.fill(); }
    else if (i % 4 === 1) { g.moveTo(-q * 0.8, q); g.lineTo(0, -q); g.lineTo(q * 0.8, q); g.closePath(); g.fill(); }
    else if (i % 4 === 2) for (const t of [-0.7, 0, 0.7]) { g.save(); g.rotate(t); g.beginPath(); g.ellipse(0, -q * 0.5, q * 0.28, q * 0.75, 0, 0, TAU); g.stroke(); g.restore(); }
    else { g.moveTo(0, -q); g.lineTo(q * 0.6, 0); g.lineTo(0, q); g.lineTo(-q * 0.6, 0); g.closePath(); g.stroke(); g.beginPath(); g.arc(0, 0, q * 0.2, 0, 7); g.fill(); }
    g.restore(); }
}
/** Fills `box` (w by h points) with the pattern. Rings far out turn equally slowly, so they share two layers; that keeps the work for the TV small. */
export function pattern(box: HTMLElement, w: number, h: number, full: boolean) {
  const unit = Math.min(w, h) / 720, reach = full ? Math.sqrt(w * w + h * h) / 2 / unit / 0.95 : 360, edge = EDGE.slice(), share = Math.min(2, devicePixelRatio || 1); while (edge[edge.length - 1] < reach) edge.push(edge[edge.length - 1] + 62 + (edge.length % 3) * 9);
  const layers: { rings: number[]; speed: number; r: number }[] = [], far: Record<string, number> = {};
  for (let i = 0; i < edge.length - 1; i++) { const speed = (i % 2 ? -1 : 1) * Math.max(SLOWEST, 0.075 - i * 0.006), k = String(speed); if (Math.abs(speed) === SLOWEST && far[k] !== undefined) { layers[far[k]].rings.push(i); layers[far[k]].r = edge[i + 1]; } else { if (Math.abs(speed) === SLOWEST) far[k] = layers.length; layers.push({ rings: [i], speed, r: edge[i + 1] }); } }
  const breath = document.createElement('div'); breath.className = 'breath';
  const layer = (r: number, draw: (g: G) => void, turn = 0) => { const c = document.createElement('canvas'), s = Math.ceil((r + 2) * unit) * 2; c.width = c.height = Math.round(s * share); c.style.cssText = `width:${s}px;height:${s}px;left:${(w - s) / 2}px;top:${(h - s) / 2}px;` + (turn ? `animation-duration:${(TAU / Math.abs(turn)).toFixed(2)}s;animation-direction:${turn < 0 ? 'reverse' : 'normal'}` : 'animation:none'); const g = c.getContext('2d')!; g.scale(unit * share, unit * share); g.translate(s / 2 / unit, s / 2 / unit); draw(g); breath.appendChild(c); };
  for (const l of layers) layer(l.r, (g) => { for (const i of l.rings) ring(g, i, edge[i], edge[i + 1]); }, l.speed);
  layer(50, (g) => { g.globalAlpha = 0.94; g.fillStyle = '#f0954a'; g.font = '600 62px "Noto Sans Devanagari"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ॐ', 0, 6); }); box.appendChild(breath);
}
