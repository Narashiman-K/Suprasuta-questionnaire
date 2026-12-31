// Plays natural voices, either as they are or softly in the background. One sound system is shared, so voices and bell blend with whatever else is playing.
import { EXTENSION, send } from './lib.tsx';
import { recording } from '../../shared/guidance.ts';
/** The voice is not on this device yet, and these words were not recorded beforehand. */
export class NoVoice extends Error { constructor() { super('To hear these words, fetch the voice first. The button is just below.'); } }
let box: { a: AudioContext; near: GainNode; far: GainNode; low: GainNode } | null = null;
/** The background voice: a little over one semitone deeper, which also makes it slower and calmer. */
export const DEEPER = 0.93;
/** Must first be called from a click, or the browser keeps it silent. */
export function sound() {
  if (!box) { const a = new AudioContext(), near = a.createGain(), far = a.createGain(), low = a.createGain(), mild = a.createBiquadFilter(), echo = a.createGain(), room = a.createConvolver(), wet = a.createGain(), soft = a.createBiquadFilter(), n = Math.round(a.sampleRate * 1.8), ir = a.createBuffer(2, n, a.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; } room.buffer = ir; wet.gain.value = 0.55; soft.type = 'lowpass'; soft.frequency.value = 5200; // a little room around a quiet sound lets it melt into the music
    near.connect(a.destination); far.connect(soft); soft.connect(a.destination); soft.connect(room); room.connect(wet); wet.connect(a.destination);
    mild.type = 'highshelf'; mild.frequency.value = 2200; mild.gain.value = -7; echo.gain.value = 0.4; low.gain.value = 0.7; low.connect(mild); mild.connect(a.destination); mild.connect(echo); echo.connect(room); box = { a, near, far, low }; } // the sharp edge of the voice is taken off
  if (box.a.state === 'suspended') void box.a.resume(); return box;
}
const clips = new Map<string, Promise<AudioBuffer>>();
export function clip(text: string, voice: string): Promise<AudioBuffer> {
  const k = `${voice}|${text}`, have = clips.get(k); if (have) return have; if (clips.size > 80) clips.clear(); const made = recording(text, voice);
  const p = (async () => { const r = made ? await fetch(made) : await send('/api/speech', { method: 'POST', headers: { 'x-suprasuta': '1', 'content-type': 'application/json' }, body: JSON.stringify({ voice, text }) }); if (r.status === 409) throw new NoVoice(); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'The natural voice could not be played.');
    return sound().a.decodeAudioData(await r.arrayBuffer()); })();
  clips.set(k, p); p.catch(() => clips.delete(k)); return p;
}
export type Playing = { stop(s?: number): void; done: Promise<void>; seconds: number };
/** `soft` is the quiet voice in the background: deeper, milder, and fading in and out. */
export function play(b: AudioBuffer, volume: number, soft = false): Playing {
  const { a, near, low } = sound(), s = a.createBufferSource(), g = a.createGain(), t = a.currentTime, d = b.duration / (soft ? DEEPER : 1); s.buffer = b; if (soft) s.playbackRate.value = DEEPER; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(volume, t + (soft ? 0.25 : 0.05)); if (soft) { g.gain.setValueAtTime(volume, t + Math.max(0.25, d - 0.3)); g.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.3, d)); }
  s.connect(g); g.connect(soft ? low : near); s.start(); const done = new Promise<void>((ok) => { s.onended = () => ok(); }); return { done, seconds: d, stop(x = 0.4) { const n = a.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, x / 3); try { s.stop(n + x); } catch { /* already over */ } } };
}
// ---- other languages: the voices that belong to Windows, Android or the browser. Only those that work on the device itself are used, so no words leave it.
export const isDevice = (v: string) => v.startsWith('device:');
export async function deviceVoices(): Promise<SpeechSynthesisVoice[]> {
  const s = globalThis.speechSynthesis; if (!s) return []; const list = () => s.getVoices().filter((v) => v.localService && (EXTENSION || !/^en([-_]|$)/i.test(v.lang)));
  if (!s.getVoices().length) await new Promise<void>((ok) => { const t = setTimeout(ok, 1500); s.addEventListener('voiceschanged', () => { clearTimeout(t); ok(); }, { once: true }); }); return list();
}
export async function playDevice(text: string, voice: string, volume: number): Promise<Playing> {
  const [, lang, ...name] = voice.split(':'), all = await deviceVoices(), v = all.find((x) => x.name === name.join(':') && x.lang === lang) ?? all.find((x) => x.lang.replace('_', '-') === lang) ?? all.find((x) => x.lang.slice(0, 2) === lang.slice(0, 2)); if (!v) throw new Error('This device has no voice for that language. Windows: Settings, Time and language, Speech, Add voices.');
  const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.volume = Math.min(1, volume); u.rate = 0.85; u.pitch = DEEPER; let end = () => {}; const done = new Promise<void>((ok) => { end = ok; u.onend = () => ok(); u.onerror = () => ok(); setTimeout(ok, 60_000); }); speechSynthesis.speak(u);
  return { done, seconds: text.length / 12, stop() { speechSynthesis.cancel(); end(); } };
}
/** The language of a line, as far as its letters tell. */
export const tongue = (t: string) => ([[/[\u0900-\u097f]/, 'hi'], [/[\u0c80-\u0cff]/, 'kn'], [/[\u0b80-\u0bff]/, 'ta'], [/[\u0c00-\u0c7f]/, 'te'], [/[\u0d00-\u0d7f]/, 'ml'], [/[\u0980-\u09ff]/, 'bn'], [/[\u0a80-\u0aff]/, 'gu']] as [RegExp, string][]).find(([r]) => r.test(t))?.[1] ?? 'en';
const WOMEN = /\b(zira|hazel|susan|heera|linda|aria|jenny|eva|catherine|kalpana|swara|samantha|karen|moira|tessa|victoria|female|sabina|caroline|nathalie|google us english|google हिन्दी)\b/i;
/** The computer's own voice that comes closest to a narrator: the language of the words first, then woman or man, then the accent. */
export function closest(all: { lang: string; name: string }[], text: string, narrator: string): string {
  const l = tongue(text), accent = narrator[0] === 'b' ? 'en-GB' : 'en-US', woman = narrator[1] !== 'm', fit = (v: { lang: string; name: string }) => Number(WOMEN.test(v.name) === woman) * 2 + Number(v.lang.replace('_', '-') === accent), v = all.filter((x) => x.lang.slice(0, 2) === l).sort((a, b) => fit(b) - fit(a))[0]; return v ? `device:${v.lang}:${v.name}` : `device:${l}:`;
}
/** One soft bell. */
export function bell(volume = 0.13) { try { const { a, far } = sound(), v = a.createGain(), t = a.currentTime; v.connect(far); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(volume, t + 0.04); v.gain.exponentialRampToValueAtTime(0.0001, t + 5); for (const [f, l] of [[396, 1], [793, 0.35], [1189, 0.12]]) { const o = a.createOscillator(), k = a.createGain(); o.frequency.value = f; k.gain.value = l; o.connect(k); k.connect(v); o.start(t); o.stop(t + 5); } } catch { /* no sound on this computer */ } }
