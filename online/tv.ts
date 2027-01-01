// The letter box between a phone and a TV. It holds locked parcels for ten minutes at most, in the host's short-lived memory, and removes each one as soon as the other side has fetched it. It cannot open them and writes nothing down.
import type { ServerResponse } from 'node:http';
import { getCache } from '@vercel/functions';
import { body, no, own, type Req } from './shared.ts';
export const config = { maxDuration: 15, api: { bodyParser: false } };
const MOST = { phone: 900_000, tv: 600 }, LAST = 199, LIFE = 600;
export default async function handler(req: Req, res: ServerResponse) {
  res.setHeader('cache-control', 'no-store'); res.setHeader('x-content-type-options', 'nosniff'); const q = new URL(req.url ?? '/', 'http://x').searchParams, room = q.get('room') ?? '', way = q.get('way') ?? '', n = Number(q.get('n') ?? 'x'), post = req.method === 'POST';
  if (!['GET', 'POST', 'OPTIONS'].includes(req.method ?? '')) { res.statusCode = 405; return res.end(); }
  if (!/^[0-9a-f]{32}$/.test(room) || (way !== 'phone' && way !== 'tv') || !Number.isInteger(n) || n < 0 || n > LAST) return no(res, 400, 'This link is not complete.');
  // What the phone page does is open to the website's own page only. A TV app has no address of its own, so its two steps are open to all; they are useless without the code.
  const byTv = (way === 'phone' && !post) || (way === 'tv' && post); if (byTv) { res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('cross-origin-resource-policy', 'cross-origin'); if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); } } else if (!own(req, res, ['GET', 'POST'])) return;
  const box = getCache({ namespace: 'gaze-tv' }), k = `${room}-${way}-${n}`;
  try {
    if (post) { let d: Buffer; try { d = await body(req, MOST[way]); } catch { return no(res, 413, 'This recording is too long.'); } const t = d.toString('latin1'); if (d.length > MOST[way]) return no(res, 413, 'This recording is too long.'); if (!/^[A-Za-z0-9+/]{40,}={0,2}$/.test(t)) return no(res, 400, 'This cannot be passed on.'); await box.set(k, t, { ttl: LIFE, name: 'parcel' }); res.statusCode = 204; return res.end(); }
    const t = await box.get(k); if (typeof t !== 'string') { res.statusCode = 204; return res.end(); } await box.delete(k).catch(() => {}); res.setHeader('content-type', 'text/plain'); res.end(t);
  } catch { no(res, 503, 'The website is busy. Please try again.'); }
}
