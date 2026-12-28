// A very small web server with the manners of Fastify, for the part of Fastify this app uses. Requests come from the page as messages, never from the network.
import { Buffer } from 'buffer';
type Handler = (req: any, reply: any) => any;
export type Asked = { method: string; url: string; headers: Record<string, string>; body?: string | ArrayBuffer | { file: File } };
export type Answered = { status: number; headers: Record<string, string>; body: string | ArrayBuffer | Blob };
export default function Fastify(_o?: unknown) {
  const routes: { method: string; re: RegExp; names: string[]; rank: string; f: Handler }[] = [], hooks: Record<string, Handler[]> = { onRequest: [], onResponse: [] }, parsers = new Map<string, any>();
  let onError: any = (e: Error, _r: any, reply: any) => reply.code(500).send({ error: e.message }), missing: Handler = (_r, reply) => reply.code(404).send({ error: 'Not found.' });
  const add = (method: string) => (url: string, a: any, b?: Handler) => { const names: string[] = []; const re = new RegExp('^' + url.replace(/[.*+?^${}()|[\]\\]/g, (c) => (c === '*' ? '(.*)' : '\\' + c)).replace(/:(\w+)/g, (_m, n) => { names.push(n); return '([^/]+)'; }) + '$'); routes.push({ method, re, names, rank: url.split('/').map((p) => (p.startsWith(':') ? '1' : p === '*' ? '2' : '0')).join(''), f: b ?? a }); routes.sort((x, y) => (x.rank < y.rank ? -1 : x.rank > y.rank ? 1 : 0)); return app; };
  const app: any = {
    get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE'), async register() {}, addHook: (n: string, f: Handler) => { hooks[n].push(f); }, setErrorHandler: (f: any) => { onError = f; }, setNotFoundHandler: (f: Handler) => { missing = f; },
    addContentTypeParser: (t: string | string[], o: any, f?: any) => { for (const x of [t].flat()) parsers.set(x, f ?? o); }, async listen() {}, async close() {}, async ready() {},
    async handle(q: Asked): Promise<Answered> {
      const u = new URL(q.url, 'http://localhost'), type = (q.headers['content-type'] ?? '').split(';')[0].trim(), body = q.body;
      const req: any = { method: q.method, url: u.pathname + u.search, headers: q.headers, query: Object.fromEntries(u.searchParams), params: {}, body: undefined, file: async (o?: any) => { if (!body || typeof body !== 'object' || !('file' in body)) return undefined; const f = body.file, max = o?.limits?.fileSize ?? 4e9, part = { truncated: f.size > max, async *[Symbol.asyncIterator]() { for (let i = 0; i < Math.min(f.size, max); i += 1 << 20) yield new Uint8Array(await f.slice(i, Math.min(max, i + (1 << 20))).arrayBuffer()); } }; return { filename: f.name, mimetype: f.type, file: part }; } };
      const headers: Record<string, string> = {}; let sent = false, value: any;
      const reply: any = { statusCode: 200, get sent() { return sent; }, code(n: number) { reply.statusCode = n; return reply; }, status: (n: number) => reply.code(n), header(k: string, v: unknown) { headers[k.toLowerCase()] = String(v); return reply; }, headers(h: Record<string, string>) { for (const k in h) reply.header(k, h[k]); return reply; }, getHeader: (k: string) => headers[k.toLowerCase()], type: (t: string) => reply.header('content-type', t), send(v: unknown) { sent = true; value = v; return reply; }, redirect(l: string) { return reply.code(302).header('location', l).send(''); }, sendFile: () => reply.code(404).send('') };
      const run = async (f: Handler) => { const v = await f(req, reply); if (!sent && v !== undefined && v !== reply) reply.send(v); };
      try {
        for (const h of hooks.onRequest) { await run(h); if (sent) break; }
        if (!sent) {
          const hit = routes.map((r) => ({ r, m: r.method === q.method ? r.re.exec(u.pathname) : null })).find((x) => x.m); if (hit) hit.r.names.forEach((n, i) => { req.params[n] = decodeURIComponent(hit.m![i + 1]); });
          if (typeof body === 'string' && type === 'application/json') { try { req.body = body ? JSON.parse(body) : undefined; } catch { throw Object.assign(new Error('The request could not be read.'), { statusCode: 400 }); } }
          else if (body instanceof ArrayBuffer) { const p = parsers.get(type); if (!p) throw Object.assign(new Error('This kind of content is not accepted.'), { statusCode: 415 }); req.body = await new Promise((ok, no) => { const r = p(req, Buffer.from(body), (e: Error | null, v: any) => (e ? no(e) : ok(v))); if (r?.then) r.then(ok, no); }); }
          await run(hit ? hit.r.f : missing); if (!sent) reply.send(undefined);
        }
      } catch (e) { sent = false; try { await run((r, p) => onError(e, r, p)); } catch (x) { reply.code(500).send({ error: String(x) }); } }
      let out: Answered['body'] = '';
      if (value?.[Symbol.asyncIterator]) { const parts: BlobPart[] = []; for await (const c of value) parts.push(new Uint8Array(c)); out = new Blob(parts, { type: headers['content-type'] }); }
      else if (value instanceof Uint8Array) out = value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer; else if (typeof value === 'string') out = value; else if (value !== undefined) { out = JSON.stringify(value); headers['content-type'] ??= 'application/json; charset=utf-8'; }
      const done = { status: reply.statusCode, headers, body: out }; for (const h of hooks.onResponse) await Promise.resolve(h(req, reply)).catch(() => {}); return done;
    },
  };
  return app;
}
