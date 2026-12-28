// Voices for guidance and affirmations. The narrator (narrator.ts) speaks English on this device. For other languages the learner may choose an online voice, from the service
// behind Microsoft Edge's "Read aloud": then only the sentence to be spoken is sent. What is spoken is kept on this device, so no sentence is made or sent twice.
import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { HEART, isNarrator } from '../shared/guidance.ts';
import { NeedsVoice, type Narrator } from './narrator.ts';
import { NotFound } from './study.ts';
import { VoiceError } from './voice.ts';

export type NaturalVoice = { id: string; name: string; gender: string; locale: string; place: string };
export interface Speaker { voices(): Promise<NaturalVoice[]>; speak(voice: string, text: string, slower: number): Promise<Uint8Array> }
export const VOICE = /^[a-z]{2,3}(-[A-Za-z]{4})?-[A-Z]{2}(-[a-z]+)?-[A-Za-z]+Neural$/, MAX_WORDS = 600;

/** Turns the service's own list into ours. Every voice in it is a natural one. */
export const tidy = (list: any[]): NaturalVoice[] => list.filter((v) => VOICE.test(v.ShortName ?? '')).map((v) => ({ id: v.ShortName, name: String(v.FriendlyName ?? v.ShortName).replace(/^Microsoft /, '').replace(/ Online.*$/, '').replace(/([a-z])(Multilingual|Expressive)$/, '$1 ($2)'), gender: v.Gender ?? '', locale: v.Locale, place: v.LocaleName ?? String(v.FriendlyName ?? '').split(' - ')[1] ?? v.Locale }));
export class EdgeSpeaker implements Speaker {
  async voices() { const { MsEdgeTTS } = await import('msedge-tts'); return tidy(await new MsEdgeTTS().getVoices()); }
  async speak(voice: string, text: string, slower: number) {
    const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts'), tts = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 30_000 });
    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3); const safe = text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!), parts: Buffer[] = [];
      for await (const b of tts.toStream(safe, { rate: `-${slower}%` }).audioStream) parts.push(b as Buffer); return Buffer.concat(parts);
    } finally { tts.close(); }
  }
}
/** A voice this app may use. Settings from before version 2.2 may still name an English online voice; those become Heart. */
export const guideOf = (v: unknown) => (typeof v === 'string' && isNarrator(v) ? v : HEART), whisperOf = (v: unknown) => (typeof v === 'string' && (isNarrator(v) || (VOICE.test(v) && !v.startsWith('en-'))) ? v : '');
export function speechRoutes(app: FastifyInstance, dir: string, speaker: Speaker, narrator: Narrator) {
  const list = path.join(dir, 'voices.json'), down = 'The natural voices could not be reached. Check your internet connection. The picture and your sound work without them.', busy = new Map<string, Promise<Uint8Array>>();
  const save = (f: string, d: Uint8Array | string) => { mkdirSync(dir, { recursive: true }); writeFileSync(f + '.part', d); renameSync(f + '.part', f); };
  const trim = () => { const all = readdirSync(dir).filter((f) => /\.(mp3|wav)$/.test(f)).map((f) => { const p = path.join(dir, f), s = statSync(p); return { p, n: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at); let sum = 0; for (const f of all) if ((sum += f.n) > 100e6) rmSync(f.p, { force: true }); };
  app.get('/api/speech/voices', async () => {
    if (existsSync(list) && Date.now() - statSync(list).mtimeMs < 7 * 86_400_000) try { return JSON.parse(readFileSync(list, 'utf8')); } catch { /* fetched again below */ }
    try { const v = await speaker.voices(); if (v.length) save(list, JSON.stringify(v)); return v; } catch { if (existsSync(list)) return JSON.parse(readFileSync(list, 'utf8')); throw new VoiceError(down); }
  });
  app.get('/api/speech/models', async () => ({ ready: narrator.best(), models: narrator.list() }));
  app.post('/api/speech/models/:id', async (req) => { const { id } = req.params as any; if (!narrator.models.some((m) => m.id === id)) throw new NotFound('Unknown voice.'); void narrator.download(id); return { ok: true }; });
  app.delete('/api/speech/models/:id', async (req) => { narrator.remove((req.params as any).id); return { ok: true }; });
  app.post('/api/speech', async (req, reply) => {
    const b = z.object({ voice: z.string().refine((v) => isNarrator(v) || VOICE.test(v)), text: z.string().trim().min(1).max(MAX_WORDS), slower: z.number().int().min(0).max(50).default(20) }).parse(req.body);
    const id = createHash('sha256').update(`${isNarrator(b.voice) ? narrator.best() ?? '' : ''}|${b.voice}|${b.slower}|${b.text}`).digest('hex'), own = isNarrator(b.voice), f = path.join(dir, id + (own ? '.wav' : '.mp3')); reply.type(own ? 'audio/wav' : 'audio/mpeg');
    if (existsSync(f)) return reply.send(readFileSync(f));
    let p = busy.get(id); if (!p) { p = (own ? narrator.say(b.voice, b.text) : speaker.speak(b.voice, b.text, b.slower)).finally(() => busy.delete(id)); busy.set(id, p); }
    const d = await p.catch((e) => { if (e instanceof NeedsVoice) throw e; console.error('Voice:', (e as Error).message); return null; }); if (!d?.length) throw new VoiceError(own ? 'The voice could not speak on this device. The picture and your sound work without it.' : down); save(f, d); trim(); return reply.send(Buffer.from(d));
  });
}
