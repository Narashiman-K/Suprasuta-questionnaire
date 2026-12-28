// For AI services that do not answer a web page directly. Only the services this app knows can be reached, and only their own addresses.
import type { ServerResponse } from 'node:http';
import { PROVIDERS } from '../server/ai/providers.ts';
import { body, no, own, type Req } from './shared.ts';
export const config = { maxDuration: 60, api: { bodyParser: false } };
const KNOWN = Object.values(PROVIDERS).filter((p) => p.baseUrl && !p.local).map((p) => new URL(p.baseUrl.split('{')[0])), PASS = ['authorization', 'x-api-key', 'anthropic-version', 'content-type', 'accept'];
export const allowed = (to: string) => { try { const u = new URL(to); return u.protocol === 'https:' && !u.username && !u.port && KNOWN.some((k) => k.host === u.host && u.pathname.startsWith(k.pathname)); } catch { return false; } };
export default async function handler(req: Req, res: ServerResponse) {
  if (!own(req, res, ['GET', 'POST'])) return; const to = String(req.headers['x-to'] ?? ''); if (!allowed(to)) return no(res, 400, 'That address is not one of the AI services.');
  const h: Record<string, string> = {}; for (const k of PASS) if (typeof req.headers[k] === 'string') h[k] = req.headers[k] as string;
  try { const d = req.method === 'POST' ? await body(req, 4_000_000) : undefined, r = await fetch(to, { method: req.method, headers: h, body: d as BodyInit | undefined, redirect: 'manual', signal: AbortSignal.timeout(55_000) }); if (r.status >= 300 && r.status < 400) return no(res, 502, 'The service sent an unexpected answer.'); res.statusCode = r.status; for (const k of ['content-type', 'retry-after']) if (r.headers.get(k)) res.setHeader(k, r.headers.get(k)!); res.end(Buffer.from(await r.arrayBuffer())); } catch { no(res, 504, 'The AI service did not answer in time.'); }
}
