// Voices for guidance and affirmations. The narrator (narrator.ts) speaks English on this device, and what it spoke is kept, so no sentence is made twice.
// Other languages use the voices of Windows, Android or the browser (web/src/speak.ts). No text is sent anywhere.
import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { HEART, isNarrator } from '../shared/guidance.ts';
import { NeedsVoice, type Narrator } from './narrator.ts';
import { NotFound } from './study.ts';
import { VoiceError } from './voice.ts';

export const MAX_WORDS = 600;
/** Goes up when the pronunciation changes, so that old sounds are made again. */
const SOUND = 2;
/** A voice of the learner's own device, for other languages: "device:hi-IN:its name". The page speaks with it; nothing reaches this server. */
export const DEVICE = /^device:[a-z]{2,3}(-[A-Za-z0-9]{2,8})*:[^<>"]{0,120}$/;
/** A voice this app may use. Settings from before version 5.0 may still name an online voice: an English one becomes Heart, another language becomes the device's own voice for it. */
export const guideOf = (v: unknown) => (typeof v === 'string' && isNarrator(v) ? v : HEART), whisperOf = (v: unknown) => { if (typeof v !== 'string') return ''; if (isNarrator(v) || DEVICE.test(v)) return v; const old = /^([a-z]{2,3}-[A-Z]{2})-.*Neural$/.exec(v)?.[1]; return old && !old.startsWith('en-') ? `device:${old}:` : ''; };
export function speechRoutes(app: FastifyInstance, dir: string, narrator: Narrator) {
  const busy = new Map<string, Promise<Uint8Array>>();
  const save = (f: string, d: Uint8Array | string) => { mkdirSync(dir, { recursive: true }); writeFileSync(f + '.part', d); renameSync(f + '.part', f); };
  const trim = () => { const all = readdirSync(dir).filter((f) => /\.(mp3|wav)$/.test(f)).map((f) => { const p = path.join(dir, f), s = statSync(p); return { p, n: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at); let sum = 0; for (const f of all) if ((sum += f.n) > 100e6) rmSync(f.p, { force: true }); };
  app.get('/api/speech/models', async () => ({ ready: narrator.best(), models: narrator.list() }));
  app.post('/api/speech/models/:id', async (req) => { const { id } = req.params as any; if (!narrator.models.some((m) => m.id === id)) throw new NotFound('Unknown voice.'); void narrator.download(id); return { ok: true }; });
  app.delete('/api/speech/models/:id', async (req) => { narrator.remove((req.params as any).id); return { ok: true }; });
  app.post('/api/speech', async (req, reply) => {
    const b = z.object({ voice: z.string().refine(isNarrator), text: z.string().trim().min(1).max(MAX_WORDS) }).parse(req.body);
    const id = createHash('sha256').update(`${SOUND}|${narrator.best() ?? ''}|${b.voice}|${b.text}`).digest('hex'), f = path.join(dir, id + '.wav'); reply.type('audio/wav');
    if (existsSync(f)) return reply.send(readFileSync(f));
    let p = busy.get(id); if (!p) { p = narrator.say(b.voice, b.text).finally(() => busy.delete(id)); busy.set(id, p); }
    const d = await p.catch((e) => { if (e instanceof NeedsVoice) throw e; console.error('Voice:', (e as Error).message); return null; }); if (!d?.length) throw new VoiceError('The voice could not speak on this device. The picture and your sound work without it.'); save(f, d); trim(); return reply.send(Buffer.from(d));
  });
}
