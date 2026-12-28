// The website's own small helpers (made into api/online by "npm run build:api"). They keep nothing, write down nothing of what passes through, and answer only the app's own pages.
import type { IncomingMessage, ServerResponse } from 'node:http';
export type Req = IncomingMessage & { body?: unknown };
export function own(req: Req, res: ServerResponse, methods: string[]) {
  res.setHeader('cache-control', 'no-store'); res.setHeader('x-content-type-options', 'nosniff');
  if (!methods.includes(req.method ?? '')) { res.statusCode = 405; res.end(); return false; }
  const o = req.headers.origin, h = req.headers['x-forwarded-host'] ?? req.headers.host; let same = req.headers['sec-fetch-site'] === 'same-origin'; if (o) try { same = new URL(o).host === h; } catch { same = false; }
  if (!same) { res.statusCode = 403; res.end('This address answers only the app.'); } return same;
}
/** The request body, whether or not the host has already read it. */
export async function body(req: Req, max: number): Promise<Buffer> {
  const b = req.body; if (Buffer.isBuffer(b)) return b; if (typeof b === 'string') return Buffer.from(b); if (b && typeof b === 'object') return Buffer.from(JSON.stringify(b));
  const c: Buffer[] = []; let n = 0; for await (const x of req) { n += x.length; if (n > max) throw new Error('too large'); c.push(x as Buffer); } return Buffer.concat(c);
}
export const no = (res: ServerResponse, status: number, error: string) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ error })); };
