/**
 * Turns speech into a whisper. A whisper is speech without the buzz of the vocal cords: breath shaped by the same mouth.
 * So the shape of the mouth is measured every ten milliseconds (linear prediction) and fed with breath noise in place of the buzz.
 */
export function whisper(x: Float32Array, rate: number): Float32Array<ArrayBuffer> {
  const N = Math.round(rate * 0.03), H = Math.round(rate * 0.01), P = Math.round(rate / 1000) - 2, out = new Float32Array(x.length + N), win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const pre = new Float32Array(x.length); for (let i = 0; i < x.length; i++) pre[i] = x[i] - 0.94 * (i ? x[i - 1] : 0); // without this the deep tones would swallow the consonants
  let seed = 22222; const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; }, breath = Float32Array.from({ length: x.length + N }, noise), f = new Float64Array(N), y = new Float64Array(N);
  for (let at = 0; at + N <= x.length; at += H) {
    for (let i = 0; i < N; i++) f[i] = pre[at + i] * win[i]; const r = new Float64Array(P + 1); for (let k = 0; k <= P; k++) for (let i = k; i < N; i++) r[k] += f[i] * f[i - k]; if (r[0] < 1e-7) continue; r[0] *= 1.0005;
    const a = new Float64Array(P + 1); a[0] = 1; let e = r[0]; for (let i = 1; i <= P; i++) { let q = r[i]; for (let j = 1; j < i; j++) q += a[j] * r[i - j]; const k = -q / e, b = a.slice(); for (let j = 1; j < i; j++) a[j] = b[j] + k * b[i - j]; a[i] = k; e *= 1 - k * k; }
    let g = 0.985; for (let j = 1; j <= P; j++, g *= 0.985) a[j] *= g; // slightly wider resonances: breathier, and never ringing
    const level = Math.sqrt(r[0] / N); let s = 0; for (let i = 0; i < N; i++) { let v = breath[at + i]; for (let j = 1; j <= P && j <= i; j++) v -= a[j] * y[i - j]; y[i] = v; s += v * v * win[i] * win[i]; } const m = (level ** 0.8 * 0.35) / (Math.sqrt(s / N) + 1e-9); // quiet sounds are lifted a little, as when whispering close to an ear
    for (let i = 0; i < N; i++) out[at + i] += y[i] * win[i] * m;
  }
  let lp = 0, top = 1e-6; for (let i = 0; i < out.length; i++) { lp += 0.045 * (out[i] - lp); out[i] -= lp; top = Math.max(top, Math.abs(out[i])); } for (let i = 0; i < out.length; i++) out[i] *= 0.8 / top; // no rumble, even loudness
  return out;
}
