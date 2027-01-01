// Opens the finished web version on this computer, with the same rules as the real website: npm run web, then http://localhost:4790
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), site = path.join(root, 'dist-web'), rules = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers.map((h) => ({ re: new RegExp('^' + h.source + '$'), h: h.headers }));
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
export const serve = (port = 4790, api = {}, models = '') => new Promise((ok) => { const s = createServer(async (q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); for (const x of rules) if (x.re.test(p)) for (const h of x.h) r.setHeader(h.key, h.value);
  const m = /^\/api\/online\/(relay|tv)$/.exec(p); if (m) { const f = api[m[1]] ?? (await import(new URL(`../api/online/${m[1]}.js`, import.meta.url))).default; return f(q, r); }
  if (models && p.startsWith('/test-models/')) { r.setHeader('access-control-allow-origin', '*'); return r.end(readFileSync(path.join(models, p.slice(13)))); }
  let f = path.join(site, p === '/' ? 'index.html' : p); if (!f.startsWith(site) || !existsSync(f) || !statSync(f).isFile()) { r.statusCode = 404; return r.end('Not found'); } r.setHeader('content-type', TYPE[path.extname(f)] ?? 'application/octet-stream'); r.end(readFileSync(f));
}).listen(port, '127.0.0.1', () => ok(s)); });
if (process.argv[1] === import.meta.filename) { await serve(); console.log('The web version is open at http://localhost:4790'); }
