// How Kokoro speaks for this app: sentence by sentence, a little slower than reading aloud, with a calm pause between sentences. The same for the recordings and for the learner's own words.
import { sentencesOf } from '../shared/guidance.ts';
export const SPEAK_RATE = 24_000;
export type Tts = { generate(text: string, o: { voice: any; speed: number }): Promise<{ audio: Float32Array }> };
/** The model pads every sentence with dead air. Everything from the first to the last sound louder than 60 dB below the loudest is kept, as in Suprasuta Audiobook Studio. */
export function trimSilence(y: Float32Array, frame = 2048, hop = 512): Float32Array {
  const n = y.length; if (!n) return y; const frames = 1 + Math.floor(n / hop), half = frame >> 1, ms = new Float64Array(frames), pre = new Float64Array(n + 1); for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + y[i] * y[i];
  let peak = 0; for (let f = 0; f < frames; f++) { ms[f] = (pre[Math.min(n, f * hop + half)] - pre[Math.max(0, f * hop - half)]) / frame; if (ms[f] > peak) peak = ms[f]; } if (peak <= 0) return y;
  let first = -1, last = -1; for (let f = 0; f < frames; f++) if (ms[f] > peak * 1e-6) { if (first < 0) first = f; last = f; } return y.slice(first * hop, Math.min(n, (last + 1) * hop));
}
export async function sayAll(tts: Tts, text: string, voice: string, speed = 0.88, gap = 0.55): Promise<Float32Array> {
  const parts: Float32Array[] = []; for (const s of sentencesOf(text)) { if (parts.length) parts.push(new Float32Array(Math.round(gap * SPEAK_RATE))); parts.push(trimSilence((await tts.generate(s, { voice, speed })).audio)); }
  const edge = Math.round(0.06 * SPEAK_RATE), out = new Float32Array(parts.reduce((n, p) => n + p.length, edge * 2)); let at = edge; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
export function wav(x: Float32Array, rate = SPEAK_RATE): Buffer { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2); return b; }
