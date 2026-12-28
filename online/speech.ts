import type { ServerResponse } from 'node:http';
import { EdgeSpeaker, MAX_WORDS, VOICE } from '../server/speech.ts';
import { body, no, own, type Req } from './shared.ts';
export const config = { maxDuration: 60 };
export default async function handler(req: Req, res: ServerResponse) {
  if (!own(req, res, ['POST'])) return; let b: any; try { b = JSON.parse((await body(req, 20_000)).toString()); } catch { return no(res, 400, 'The request could not be read.'); }
  if (typeof b?.voice !== 'string' || !VOICE.test(b.voice) || typeof b.text !== 'string' || !b.text.trim() || b.text.length > MAX_WORDS || !(Number.isInteger(b.slower) && b.slower >= 0 && b.slower <= 50)) return no(res, 400, 'Some of the details were not valid.');
  try { const d = await new EdgeSpeaker().speak(b.voice, b.text, b.slower); if (!d.length) throw new Error('empty'); res.setHeader('content-type', 'audio/mpeg'); res.end(Buffer.from(d)); } catch { no(res, 502, 'The natural voice could not be reached.'); }
}
