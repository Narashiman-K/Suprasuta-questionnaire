// Plays natural voices, either as they are or as a whisper. One sound system is shared, so voice, whisper and bell blend with whatever else is playing.
import { send } from './lib.tsx';
import { isNarrator, recording } from '../../shared/guidance.ts';
import { whisper } from './whisper.ts';
/** The voice is not on this device yet, and these words were not recorded beforehand. */
export class NoVoice extends Error { constructor() { super('To hear these words, fetch the voice first. The button is just below.'); } }
let box: { a: AudioContext; near: GainNode; far: GainNode } | null = null;
/** Must first be called from a click, or the browser keeps it silent. */
export function sound() {
  if (!box) { const a = new AudioContext(), near = a.createGain(), far = a.createGain(), room = a.createConvolver(), wet = a.createGain(), soft = a.createBiquadFilter(), n = Math.round(a.sampleRate * 1.8), ir = a.createBuffer(2, n, a.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; } room.buffer = ir; wet.gain.value = 0.55; soft.type = 'lowpass'; soft.frequency.value = 5200; // a little room around the whisper lets it melt into the music
    near.connect(a.destination); far.connect(soft); soft.connect(a.destination); soft.connect(room); room.connect(wet); wet.connect(a.destination); box = { a, near, far }; }
  if (box.a.state === 'suspended') void box.a.resume(); return box;
}
const clips = new Map<string, Promise<AudioBuffer>>();
export function clip(text: string, voice: string, whispered = false): Promise<AudioBuffer> {
  const k = `${whispered}|${voice}|${text}`, have = clips.get(k); if (have) return have; if (clips.size > 80) clips.clear(); const made = recording(text, voice);
  const p = (async () => { const r = made ? await fetch(made) : await send('/api/speech', { method: 'POST', headers: { 'x-suprasuta': '1', 'content-type': 'application/json' }, body: JSON.stringify({ voice, text, slower: isNarrator(voice) ? 0 : whispered ? 24 : 20 }) }); if (r.status === 409) throw new NoVoice(); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'The natural voice could not be played.');
    const { a } = sound(), b = await a.decodeAudioData(await r.arrayBuffer()); if (!whispered) return b; const w = whisper(b.getChannelData(0), b.sampleRate), o = a.createBuffer(1, w.length, b.sampleRate); o.copyToChannel(w, 0); return o; })();
  clips.set(k, p); p.catch(() => clips.delete(k)); return p;
}
export type Playing = { stop(s?: number): void; done: Promise<void>; seconds: number };
export function play(b: AudioBuffer, volume: number, whispered = false): Playing {
  const { a, near, far } = sound(), s = a.createBufferSource(), g = a.createGain(), t = a.currentTime, d = b.duration; s.buffer = b; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(volume, t + (whispered ? 0.9 : 0.05)); if (whispered) { g.gain.setValueAtTime(volume, t + Math.max(0.9, d - 1)); g.gain.linearRampToValueAtTime(0.0001, t + Math.max(1, d)); }
  s.connect(g); g.connect(whispered ? far : near); s.start(); const done = new Promise<void>((ok) => { s.onended = () => ok(); }); return { done, seconds: d, stop(x = 0.4) { const n = a.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, x / 3); try { s.stop(n + x); } catch { /* already over */ } } };
}
/** One soft bell. */
export function bell(volume = 0.13) { try { const { a, far } = sound(), v = a.createGain(), t = a.currentTime; v.connect(far); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(volume, t + 0.04); v.gain.exponentialRampToValueAtTime(0.0001, t + 5); for (const [f, l] of [[396, 1], [793, 0.35], [1189, 0.12]]) { const o = a.createOscillator(), k = a.createGain(); o.frequency.value = f; k.gain.value = l; o.connect(k); k.connect(v); o.start(t); o.stop(t + 5); } } catch { /* no sound on this computer */ } }
