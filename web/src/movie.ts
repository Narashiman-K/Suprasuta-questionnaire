// Turns a gaze picture into a file that moves: a GIF of one breath that repeats without a jump, or a video, silent or with sound.
// Every frame is drawn on purpose, not filmed from the screen, so a slow computer gives the same smooth result, only later.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { Painter } from './scenes.ts';

export const BREATH = 10, breathAt = (t: number) => (1 - Math.cos((t / BREATH) * Math.PI * 2)) / 2;
export type Way = { step: (part: number) => void; stopped: () => boolean };
export class Stopped extends Error { constructor() { super('Stopped.'); } }
const rest = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); }); // lets the page breathe, also while its window is in the background

// ---------- GIF
/** The 256 colours that suit all frames together: the colour space is cut where most of it is used. */
export function palette(px: Uint8ClampedArray[]): Uint8Array {
  const n = new Uint32Array(32768); for (const d of px) for (let i = 0; i < d.length; i += 4) n[((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)]++;
  type Box = { c: number[]; w: number; ch: number; span: number }; const of = (c: number[]): Box => { let w = 0, ch = 0, span = -1; for (const k of c) w += n[k]; for (const s of [10, 5, 0]) { let lo = 31, hi = 0; for (const k of c) { const v = (k >> s) & 31; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > span) { span = hi - lo; ch = s; } } return { c, w, ch, span }; };
  const used: number[] = []; for (let k = 0; k < n.length; k++) if (n[k]) used.push(k); const boxes = [of(used)];
  while (boxes.length < 256) { let at = -1, best = 0; boxes.forEach((b, i) => { const v = b.span * Math.sqrt(b.w); if (b.c.length > 1 && b.span > 0 && v > best) { best = v; at = i; } }); if (at < 0) break; const b = boxes[at]; b.c.sort((x, y) => ((x >> b.ch) & 31) - ((y >> b.ch) & 31)); let s = 0, i = 0; while (i < b.c.length - 1 && s + n[b.c[i]] <= b.w / 2) s += n[b.c[i++]]; i = Math.max(1, i); boxes.splice(at, 1, of(b.c.slice(0, i)), of(b.c.slice(i))); }
  const out = new Uint8Array(768); boxes.forEach((b, i) => { let r = 0, g = 0, l = 0; for (const k of b.c) { r += (k >> 10) * n[k]; g += ((k >> 5) & 31) * n[k]; l += (k & 31) * n[k]; } [r, g, l].forEach((v, j) => { out[i * 3 + j] = Math.round((v / Math.max(1, b.w)) * 255 / 31); }); }); return out;
}
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21].map((v) => (v / 63 - 0.5) * 9);
/** Writes frames one after the other. Soft colour changes are mixed from small dots, because a GIF has only 256 colours. */
export class Gif {
  #b = new Uint8Array(1 << 20); #n = 0; #near = new Int16Array(262144).fill(-1); #trie = new Uint16Array(4096 * 256); w: number; h: number; colours: Uint8Array;
  constructor(w: number, h: number, colours: Uint8Array) { this.w = w; this.h = h; this.colours = colours; this.#text('GIF89a'); this.#two(w); this.#two(h); this.#put(0xf7, 0, 0); this.#all(colours); this.#put(0x21, 0xff, 11); this.#text('NETSCAPE2.0'); this.#put(3, 1, 0, 0, 0); }
  #room(k: number) { if (this.#n + k > this.#b.length) { const b = new Uint8Array(Math.max(this.#b.length * 2, this.#n + k)); b.set(this.#b); this.#b = b; } }
  #put(...v: number[]) { this.#room(v.length); for (const x of v) this.#b[this.#n++] = x; } #two(v: number) { this.#put(v & 255, v >> 8); } #text(t: string) { this.#put(...[...t].map((c) => c.charCodeAt(0))); } #all(a: Uint8Array) { this.#room(a.length); this.#b.set(a, this.#n); this.#n += a.length; }
  #index(r: number, g: number, b: number) { const k = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2); let at = this.#near[k]; if (at < 0) { let best = 1e9; const c = this.colours; for (let i = 0; i < 256; i++) { const x = c[i * 3] - r, y = c[i * 3 + 1] - g, z = c[i * 3 + 2] - b, d = x * x * 3 + y * y * 6 + z * z; if (d < best) { best = d; at = i; } } this.#near[k] = at; } return at; }
  /** `wait` is in hundredths of a second. */
  frame(d: Uint8ClampedArray, wait: number) {
    const { w, h } = this, px = new Uint8Array(w * h), fit = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const o = BAYER[((y & 7) << 3) | (x & 7)]; px[i] = this.#index(fit(d[i * 4] + o), fit(d[i * 4 + 1] + o), fit(d[i * 4 + 2] + o)); }
    this.#put(0x21, 0xf9, 4, 4); this.#two(wait); this.#put(0, 0, 0x2c, 0, 0, 0, 0); this.#two(w); this.#two(h); this.#put(0, 8);
    const t = this.#trie; t.fill(0); let bits = 0, held = 0, size = 9, next = 258, block = new Uint8Array(256), len = 0; const flush = () => { if (len) { block[0] = len; this.#all(block.subarray(0, len + 1)); len = 0; } }, out = (c: number) => { held |= c << bits; bits += size; while (bits >= 8) { block[++len] = held & 255; if (len === 255) flush(); held >>>= 8; bits -= 8; } };
    out(256); let at = px[0]; for (let i = 1; i < px.length; i++) { const k = (at << 8) | px[i], go = t[k]; if (go) { at = go; continue; } out(at); if (next < 4096) { if (next === 1 << size && size < 12) size++; t[k] = next++; } else { out(256); t.fill(0); size = 9; next = 258; } at = px[i]; }
    out(at); if (next === 1 << size && size < 12) size++; out(257); if (bits) { block[++len] = held & 255; } flush(); this.#put(0);
  }
  done() { this.#put(0x3b); return new Blob([this.#b.slice(0, this.#n)], { type: 'image/gif' }); }
}
/** One breath, ten seconds. The end melts into the beginning, so it repeats without a jump. */
export async function toGif(cv: HTMLCanvasElement, p: Painter, way: Way, perSecond = 12.5): Promise<Blob> {
  const { width: w, height: h } = cv, N = Math.round(BREATH * perSecond), MELT = Math.round(perSecond * 1.5), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!;
  const still = (i: number) => { const t = i / perSecond; g.globalAlpha = 1; p.draw(t, breathAt(t)); g.drawImage(cv, 0, 0); if (i >= N - MELT) { g.globalAlpha = (i - (N - MELT) + 1) / (MELT + 1); p.draw(t - BREATH, breathAt(t)); g.drawImage(cv, 0, 0); } return g.getImageData(0, 0, w, h).data; };
  const some: Uint8ClampedArray[] = []; for (let k = 0; k < 10; k++) some.push(still(Math.round((k * N) / 10))); await rest(); const gif = new Gif(w, h, palette(some));
  for (let i = 0; i < N; i++) { if (way.stopped()) throw new Stopped(); gif.frame(still(i), Math.round(100 / perSecond)); way.step((i + 1) / N); await rest(); } return gif.done();
}

// ---------- video
type Look = { codec: string; box: 'avc' | 'vp9' | 'av1' };
const LOOKS: Look[] = [...['640033', '640032', '64002a', '640028', '4d0033', '4d0028', '42e028'].map((x) => ({ codec: `avc1.${x}`, box: 'avc' as const })), { codec: 'vp09.00.51.08', box: 'vp9' }, { codec: 'av01.0.12M.08', box: 'av1' }];
const need = () => { if (!('VideoEncoder' in globalThis)) throw new Error('This browser cannot make videos. Chrome, Edge and the Windows app can. A GIF works everywhere.'); };
/** The best way this device can write a video of this size. The first kinds play nearly everywhere. */
async function look(width: number, height: number, bitrate: number, framerate: number): Promise<VideoEncoderConfig & Look> { need(); for (const l of LOOKS) { const c = { codec: l.codec, width, height, bitrate, framerate, ...(l.box === 'avc' ? { avc: { format: 'avc' as const } } : {}) }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return { ...c, box: l.box }; } catch { /* the next one */ } } throw new Error('This device cannot write a video of this size. Please choose the smaller one, or a GIF.'); }
async function tone(rate: number): Promise<AudioEncoderConfig & { box: 'aac' | 'opus' }> { if ('AudioEncoder' in globalThis) for (const [codec, box] of [['mp4a.40.2', 'aac'], ['opus', 'opus']] as const) { const c = { codec, sampleRate: rate, numberOfChannels: 2, bitrate: 160_000 }; try { if ((await AudioEncoder.isConfigSupported(c)).supported) return { ...c, box }; } catch { /* the next one */ } } throw new Error('This browser cannot put sound into a video. Choose “Silence”, or use Chrome, Edge or the Windows app.'); }
export async function toVideo(cv: HTMLCanvasElement, p: Painter, seconds: number, sound: AudioBuffer | null, way: Way, perSecond = 30): Promise<{ blob: Blob; kind: string }> {
  const { width, height } = cv, big = width * height > 3e6, v = await look(width, height, big ? 28e6 : 9e6, perSecond), a = sound && await tone(sound.sampleRate), { box, ...config } = v; let bad: Error | null = null;
  const target = new ArrayBufferTarget(), mux = new Muxer({ target, fastStart: 'in-memory', video: { codec: box, width, height, frameRate: perSecond }, ...(a ? { audio: { codec: a.box, sampleRate: a.sampleRate, numberOfChannels: 2 } } : {}) });
  const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: (e) => { bad = e; } }); enc.configure(config); let ae: AudioEncoder | null = null;
  try {
    if (a && sound) { const { box: _b, ...ac } = a; ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: (e) => { bad = e; } }); ae.configure(ac); const L = sound.getChannelData(0), R = sound.getChannelData(Math.min(1, sound.numberOfChannels - 1)), K = 4800; for (let i = 0; i < L.length; i += K) { const n = Math.min(K, L.length - i), d = new Float32Array(n * 2); d.set(L.subarray(i, i + n)); d.set(R.subarray(i, i + n), n); const x = new AudioData({ format: 'f32-planar', sampleRate: a.sampleRate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / a.sampleRate) * 1e6), data: d }); ae.encode(x); x.close(); if (i % (K * 50) === 0) await rest(); } await ae.flush(); }
    const N = Math.round(seconds * perSecond); for (let i = 0; i < N; i++) { if (way.stopped()) throw new Stopped(); if (bad) throw bad; const t = i / perSecond; p.draw(t, breathAt(t)); const f = new VideoFrame(cv, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / perSecond) }); enc.encode(f, { keyFrame: i % (perSecond * 4) === 0 }); f.close(); way.step((i + 1) / N); do await rest(); while (enc.encodeQueueSize > 6 && !bad); }
    await enc.flush(); if (bad) throw bad; mux.finalize(); return { blob: new Blob([target.buffer], { type: 'video/mp4' }), kind: `${box}${a ? ' ' + a.box : ''}` };
  } finally { for (const x of [enc, ae]) if (x && x.state !== 'closed') x.close(); }
}

// ---------- the sound of a video
/** Seven soft notes, each fading into the next. Used while gazing and in videos. */
export function hums(a: BaseAudioContext, out: AudioNode, at: number, k: number, keep?: (o: OscillatorNode) => void) { const base = [132, 148.5, 165, 176, 198, 220, 247.5][k % 7]; for (const [m, l] of [[1, 0.5], [1.004, 0.4], [1.5, 0.16], [2, 0.12], [0.5, 0.45]]) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = base * m; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(l * 0.3, at + 7); g.gain.linearRampToValueAtTime(0, at + 21); o.connect(g); g.connect(out); o.start(at); o.stop(at + 21.1); keep?.(o); } }
/** Mixes everything at once: `file` for a sound of your own, `notes` for the app's own sound, and quiet lines on top. The balance is the one set by ear; only the whole is brought to a normal loudness. */
export async function mix(seconds: number, x: { file?: AudioBuffer; notes?: boolean; vol: number; lines: AudioBuffer[]; quiet: number; deeper: number }): Promise<AudioBuffer> {
  const RATE = 48_000, a = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), all = a.createGain(), bed = a.createGain(); all.connect(a.destination); all.gain.setValueAtTime(0, 0); all.gain.linearRampToValueAtTime(1, 2); all.gain.setValueAtTime(1, Math.max(2, seconds - 4)); all.gain.linearRampToValueAtTime(0, seconds); bed.connect(all);
  if (x.notes) { const soft = a.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 900; bed.gain.value = x.vol * 0.5; soft.connect(bed); for (let k = 0, t = 0; t < seconds; t += 14, k++) hums(a, soft, t, k); }
  if (x.file) { const OVER = 3, d = x.file.duration, long = d > OVER * 4; bed.gain.value = x.vol; for (let t = 0, first = true; t < seconds; t += long ? d - OVER : d, first = false) { const s = a.createBufferSource(), g = a.createGain(); s.buffer = x.file; if (long) { g.gain.setValueAtTime(first ? 1 : 0, t); if (!first) g.gain.linearRampToValueAtTime(1, t + OVER); g.gain.setValueAtTime(1, t + d - OVER); g.gain.linearRampToValueAtTime(0, t + d); } s.connect(g); g.connect(bed); s.start(t); } }
  if (x.lines.length) { const low = a.createBiquadFilter(); low.type = 'highshelf'; low.frequency.value = 2200; low.gain.value = -7; low.connect(all); for (let t = 6, i = 0; ; i = (i + 1) % x.lines.length) { const b = x.lines[i], d = b.duration / x.deeper; if (t + d > seconds - 3) break; const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = x.deeper; g.gain.value = x.quiet; s.connect(g); g.connect(low); s.start(t); t += d + 5; } }
  const b = await a.startRendering(); let top = 0; for (let c = 0; c < 2; c++) for (const v of b.getChannelData(c)) if (Math.abs(v) > top) top = Math.abs(v); if (top > 1e-4) for (let c = 0; c < 2; c++) { const d = b.getChannelData(c), k = 0.7 / top; for (let i = 0; i < d.length; i++) d[i] *= k; } return b;
}
