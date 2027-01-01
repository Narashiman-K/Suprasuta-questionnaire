// Lets the app open without internet, and shows reminders. It keeps only the app's own program files, never anything of the learner's.
const SHELL = 'shell-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') { if (u.pathname !== '/') return; // other pages, such as the one for the TV, are not the app's start page
    e.respondWith((async () => { const c = await caches.open(SHELL); try { const r = await fetch(e.request); if (r.ok) { await c.put('/', r.clone()); void tidy(c, await r.clone().text()); } return r; } catch { return (await c.match('/')) ?? Response.error(); } })()); return; }
  if (/^\/(assets|pdfjs|ort|spoken|kokoro)\//.test(u.pathname) || /\.(png|webmanifest)$/.test(u.pathname)) e.respondWith((async () => { const c = await caches.open(SHELL), had = await c.match(e.request); if (had) return had; const r = await fetch(e.request); if (r.ok && r.status === 200) await c.put(e.request, r.clone()); return r; })());
});
// When a new version arrives, program files older than a month are let go.
async function tidy(c, html) { const main = /assets\/index-[\w-]+\.js/.exec(html)?.[0]; if (!main || (await c.match('/' + main))) return; for (const k of await c.keys()) { const r = await c.match(k), d = Date.parse(r?.headers.get('date') ?? ''); if (d && Date.now() - d > 30 * 86400e3 && new URL(k.url).pathname.startsWith('/assets/')) await c.delete(k); } }
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil((async () => { const [w] = await self.clients.matchAll({ type: 'window' }); if (w) { await w.focus(); } else await self.clients.openWindow('/#todo'); })()); });
