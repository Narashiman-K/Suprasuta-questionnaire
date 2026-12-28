// Speech to text. The learner's browser records, this turns it into words, and the learner checks them before anything is marked.
// Two interchangeable ways: Whisper on this device (default), or Groq's hosted Whisper when the document allows cloud AI.
// Recordings are held in memory only and never saved.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { MODELS, type VoiceModel } from './voice-models.ts';

export class VoiceError extends Error {}
export interface Transcriber { transcribe(audio: Float32Array, language: string): Promise<string> }
export const RATE = 16_000, MAX_SECONDS = 300;

export function readWav(b: Buffer): Float32Array {
  if (b.length < 44 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new VoiceError('The recording could not be read.');
  let o = 12, ok = false;
  while (o + 8 <= b.length) {
    const id = b.toString('latin1', o, o + 4), size = b.readUInt32LE(o + 4);
    if (id === 'fmt ') ok = b.readUInt16LE(o + 8) === 1 && b.readUInt16LE(o + 10) === 1 && b.readUInt32LE(o + 12) === RATE && b.readUInt16LE(o + 22) === 16;
    if (id === 'data') {
      if (!ok) break;
      const n = Math.min(size, b.length - o - 8) >> 1, x = new Float32Array(n);
      for (let i = 0; i < n; i++) x[i] = b.readInt16LE(o + 8 + i * 2) / 32768;
      if (n > RATE * (MAX_SECONDS + 5)) throw new VoiceError('That recording is longer than 5 minutes. Please answer in shorter parts.');
      return x;
    }
    o += 8 + size + (size & 1);
  }
  throw new VoiceError('The recording is not in the expected format.');
}
const FRAME = 320; // 20 ms
function loudness(a: Float32Array) { const out = new Float32Array(Math.floor(a.length / FRAME)); for (let f = 0; f < out.length; f++) { let s = 0; for (let i = f * FRAME; i < (f + 1) * FRAME; i++) s += a[i] * a[i]; out[f] = Math.sqrt(s / FRAME); } return out; }
// Whisper invents words when given silence, so a recording with no voice is never sent to it.
export function hasSpeech(a: Float32Array) { const l = loudness(a), s = [...l].sort((x, y) => x - y), quiet = s[Math.floor(s.length * 0.1)] ?? 0; return l.filter((x) => x > Math.max(0.006, quiet * 2.5)).length * 0.02 >= 0.3 || (quiet > 0.02 && s.length > 25); }
// Whisper hears at most 30 seconds at once. The recording is cut at its quietest moments, with no overlap, so nothing is lost or repeated.
export function split(a: Float32Array, max = 28 * RATE, min = 12 * RATE): Float32Array[] {
  const out: Float32Array[] = [], l = loudness(a); let from = 0;
  while (a.length - from > max) {
    let best = Infinity, cut = from + max; const w = 10; // 200 ms window
    for (let f = Math.ceil((from + min) / FRAME); f + w < (from + max) / FRAME; f++) { let s = 0; for (let i = f; i < f + w; i++) s += l[i]; if (s < best) { best = s; cut = (f + w / 2) * FRAME; } }
    out.push(a.subarray(from, cut)); from = cut;
  }
  out.push(a.subarray(from)); return out;
}

/** Model files on this device: fetched only when asked, checked, listed and removed. */
export class ModelFiles {
  dir: string; models: VoiceModel[]; progress = new Map<string, { done: number; error: string | null }>();
  constructor(dir: string, models: VoiceModel[]) { this.dir = dir; this.models = models; }
  #folder(m: VoiceModel) { return path.join(this.dir, m.id); }
  ready(id: string) { const m = this.models.find((x) => x.id === id); return !!m && m.files.every((f) => { const p = path.join(this.#folder(m), f.name); return existsSync(p) && statSync(p).size === f.size; }); }
  list() { return this.models.map((m) => { const p = this.progress.get(m.id); return { id: m.id, label: m.label, about: m.about, mb: Math.round(m.files.reduce((s, f) => s + f.size, 0) / 1e6), state: this.ready(m.id) ? 'ready' : p && !p.error ? 'downloading' : 'none', percent: p ? Math.round((100 * p.done) / m.files.reduce((s, f) => s + f.size, 0)) : 0, error: p?.error ?? null }; }); }
  // Only starts when the person asks. Each file must match the size and fingerprint recorded in this app, or it is thrown away.
  async download(id: string) {
    const m = this.models.find((x) => x.id === id); if (!m) throw new VoiceError('Unknown speech model.');
    if (this.ready(id) || (this.progress.get(id) && !this.progress.get(id)!.error)) return;
    const p = { done: 0, error: null as string | null }; this.progress.set(id, p);
    try {
      for (const f of m.files) {
        const to = path.join(this.#folder(m), f.name), tmp = to + '.part'; mkdirSync(path.dirname(to), { recursive: true });
        if (existsSync(to) && statSync(to).size === f.size) { p.done += f.size; continue; }
        const r = await fetch(`https://huggingface.co/${m.repo}/resolve/${m.revision}/${f.name}`, { signal: AbortSignal.timeout(3_600_000) }); if (!r.ok || !r.body) throw new Error(`status ${r.status}`);
        const h = createHash('sha256');
        await pipeline(Readable.fromWeb(r.body as any), new Transform({ transform(c, _e, cb) { p.done += c.length; h.update(c); cb(null, c); } }), createWriteStream(tmp));
        if (h.digest('hex') !== f.sha256) { rmSync(tmp, { force: true }); throw new Error('the file did not match its fingerprint'); }
        renameSync(tmp, to);
      }
      this.progress.delete(id);
    } catch (e) { p.error = `The download did not finish (${(e as Error).message}). Check your connection and try again.`; }
  }
  remove(id: string) { const m = this.models.find((x) => x.id === id); if (!m) return; this.letGo(id); this.progress.delete(id); rmSync(this.#folder(m), { recursive: true, force: true }); }
  /** Called before a model's files are removed. */
  letGo(_id: string) {}
}

export class LocalWhisper extends ModelFiles implements Transcriber {
  #worker: Worker | null = null; #model = ''; #wait = new Map<number, { w: Worker; ok: (t: string) => void; no: (e: Error) => void }>(); #n = 0; #idle: NodeJS.Timeout | null = null; #queue: Promise<unknown> = Promise.resolve(); model = '';
  constructor(dir: string) { super(dir, MODELS); }
  override letGo(id: string) { if (this.#model === id) this.#close(); }
  transcribe(audio: Float32Array, language: string): Promise<string> { const r = this.#queue.then(() => this.#run(audio, language)); this.#queue = r.catch(() => {}); return r; }
  async #run(audio: Float32Array, language: string) {
    if (!this.ready(this.model)) throw new VoiceError('The speech model is not on this device yet.');
    if (this.#idle) clearTimeout(this.#idle);
    if (this.#model !== this.model) this.#close();
    if (!this.#worker) {
      this.#model = this.model;
      const w = (this.#worker = new Worker(new URL(import.meta.url.endsWith('.ts') ? './voice-worker.ts' : './voice-worker.mjs', import.meta.url), { workerData: { dir: this.dir, model: this.model } }));
      const fail = (m: string) => { for (const [i, x] of this.#wait) if (x.w === w) { this.#wait.delete(i); x.no(new VoiceError(m)); } if (this.#worker === w) { this.#worker = null; this.#model = ''; } };
      w.on('message', (m: any) => { const x = this.#wait.get(m.id); this.#wait.delete(m.id); m.error ? x?.no(new VoiceError('Speech recognition failed on this device. You can type your answer instead.')) : x?.ok(m.text); if (m.error) console.error('Speech recognition:', m.error); });
      w.on('error', (e: any) => { console.error('Speech recognition:', e.message); fail('Speech recognition could not start on this device. You can type your answer instead.'); }); w.on('exit', () => fail('Speech recognition stopped. Please try again.'));
    }
    const id = ++this.#n, copy = new Float32Array(audio);
    try { return await new Promise<string>((ok, no) => { this.#wait.set(id, { w: this.#worker!, ok, no }); this.#worker!.postMessage({ id, audio: copy, language }, [copy.buffer]); }); }
    finally { this.#idle = setTimeout(() => this.#close(), 300_000); this.#idle.unref(); } // gives the memory back after five quiet minutes
  }
  #close() { const w = this.#worker; this.#worker = null; this.#model = ''; void w?.terminate(); }
  stop() { if (this.#idle) clearTimeout(this.#idle); this.#close(); }
}
export async function groqWhisper(wav: Buffer, key: string, language: string): Promise<string> {
  const f = new FormData(); f.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'answer.wav'); f.append('model', 'whisper-large-v3-turbo'); f.append('language', language); f.append('response_format', 'json'); f.append('temperature', '0');
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: f, signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!r?.ok) throw new VoiceError(r?.status === 429 ? 'Groq\'s free limit for speech is reached for now. Try again shortly, or use speech recognition on this device.' : 'Groq could not transcribe this. Try again, or use speech recognition on this device.');
  return String(((await r.json()) as any).text ?? '').trim();
}
