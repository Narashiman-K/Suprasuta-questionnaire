import type { ServerResponse } from 'node:http';
import { EdgeSpeaker } from '../server/speech.ts';
import { no, own, type Req } from './shared.ts';
export default async function handler(req: Req, res: ServerResponse) { if (!own(req, res, ['GET'])) return; try { const l = await new EdgeSpeaker().voices(); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(l)); } catch { no(res, 502, 'The natural voices could not be reached.'); } }
