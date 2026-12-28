// The app's own server, inside the browser. It is the same code the Windows app runs; only the disk, the database and the network beneath it are different.
import './globals.ts';
import { Buffer } from 'buffer';
import { files, mount, quietly } from './shims/fs.ts';
import { DatabaseSync, disk, ready } from './shims/sqlite.ts';
import { SHARED, Sync, type Memory, type Note } from '../../../server/sync.ts';
import { PROVIDERS } from '../../../server/ai/providers.ts';
import type { Speaker, NaturalVoice } from '../../../server/speech.ts';
import { DeviceFolder, GoogleDrive, OneDrive, Picked, type Place } from './stores.ts';
import { lock, unlock } from './vault.ts';
import { device } from '../remember.ts';

export type Home = { kind: 'browser' } | { kind: 'folder'; handle: FileSystemDirectoryHandle; name: string } | { kind: 'onedrive' | 'google'; id: string; name: string };
const say = (type: string, data?: unknown) => postMessage({ type, data });

// ---------- the network. AI services that do not answer a browser directly are reached through this website's own small relay, which keeps nothing.
const net = fetch.bind(globalThis), hosts = new Set(Object.values(PROVIDERS).filter((p) => p.baseUrl && !p.local).map((p) => new URL(p.baseUrl).host)), around = new Set<string>();
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.origin); if (!hosts.has(u.host)) return net(input, init);
  const refused = () => Object.assign(new Error(`${u.host} does not answer web pages directly. Your key was not sent. You can allow the website to pass requests on, under AI.`), { name: 'NeedsRelay' });
  if (!around.has(u.host)) try { return await net(input, u.host === 'api.anthropic.com' ? { ...init, headers: { ...(init?.headers as any), 'anthropic-dangerous-direct-browser-access': 'true' } } : init); } catch (e) { if ((e as Error).name !== 'TypeError' || !navigator.onLine) throw e; around.add(u.host); }
  if (!relayAllowed()) throw refused(); // a key passes through the website only when the learner has said so
  const h = new Headers(init?.headers); h.set('x-to', u.href); return net('/api/online/relay', { ...init, headers: h, redirect: 'follow' });
};
const online: Speaker = {
  async voices() { const r = await net('/api/online/voices'); if (!r.ok) throw new Error(`voices ${r.status}`); return (await r.json()) as NaturalVoice[]; },
  async speak(voice, text, slower) { const r = await net('/api/online/speech', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voice, text, slower }) }); if (!r.ok) throw new Error(`speech ${r.status}`); return Buffer.from(await r.arrayBuffer()); },
};

const relayAllowed = () => { const p = me(); return !!p && db.one("SELECT value FROM settings WHERE profile_id=? AND key='allowRelay'", p)?.value === 'true'; };
let app: any, sync: Sync | null = null, place: Place | null = null, home: Home = { kind: 'browser' }, db: any, parts: any, sending = false, sendProblem: string | null = null, jar = '';
const memory = (d: any): Memory => { let n = 0; return { base: () => (disk.names().includes('/agreed.db') ? disk.read('/agreed.db') : null), keep: (x) => { disk.drop('/agreed.db'); disk.write('/agreed.db', x); }, note: () => { const r = d.prepare("SELECT v FROM note WHERE k='agreed'").get(); return r ? JSON.parse(r.v) : { stamp: null, hash: null, id: null }; }, mark: (x: Note) => { d.prepare("INSERT OR REPLACE INTO note VALUES('agreed',?)").run(JSON.stringify(x)); },
  temp: (x) => { const file = `/temp-${n++}.db`; disk.drop(file); if (x) disk.write(file, x); return { file, read: () => disk.read(file), drop: () => disk.drop(file) }; } }; };
let disks: any;
const forgetAgreed = () => { disk.drop('/agreed.db'); disks.exec("DELETE FROM note WHERE k='agreed'"); };

async function start(version: string) {
  await ready(); for (const n of disk.names()) if (n.startsWith('/temp-')) disk.drop(n);
  const fsdb = (disks = new DatabaseSync('/files.db')); fsdb.exec('PRAGMA synchronous=NORMAL; CREATE TABLE IF NOT EXISTS note(k TEXT PRIMARY KEY, v TEXT NOT NULL)'); mount(fsdb, { '/app/package.json': JSON.stringify({ version }) });
  // pdf.js looks for its helper here instead of starting another worker.
  (globalThis as any).pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs' as string).catch(() => undefined);
  const [{ Db }, { Router }, { Study }, { Library }, { Jobs }, { LocalWhisper }, { Reminders }, { ProfileFolder }, { buildApp }, { SignIn }, { mkdirSync }, { KeyShare }] = await Promise.all([import('../../../server/db.ts'), import('../../../server/ai/router.ts'), import('../../../server/study.ts'), import('../../../server/library.ts'), import('../../../server/jobs.ts'), import('../../../server/voice.ts'), import('../../../server/tasks.ts'), import('../../../server/files.ts'), import('../../../server/app.ts'), import('../../../server/oauth.ts'), import('./shims/fs.ts'), import('../../../server/key-share.ts')]);
  mkdirSync('/data/files', { recursive: true }); mkdirSync('/data/sounds', { recursive: true }); mkdirSync('/Profiles', { recursive: true });
  let master = await unlock<string>('master'); if (!master) { master = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'); await lock('master', master); }
  db = new Db('/questionnaire.db'); const router = new Router(db, Buffer.from(master, 'base64')), study = new Study(db, router), lib = new Library(db, '/QnA-Built-by-apps', '/data/files'), jobs = new Jobs(study, lib); lib.near = fetchFile;
  const voice = new LocalWhisper('/data/speech'), reminders = new Reminders(db, () => study.clock(), (title: string, body: string) => say('notice', { title, body })), folder = new ProfileFolder(db, lib, () => study.clock());
  const keys = new KeyShare(db, router); app = await buildApp({ keys, db, router, study, lib, jobs, voice, reminders, folder, speaker: online, online: true, signIn: new SignIn('/none'), dataDir: '/data', webDir: '/none', port: 4780, sync: { get state() { return state(); }, now: () => all() } as any });
  parts = { Db, lib, folder, keys }; jar = (await unlock<string>('jar')) ?? ''; const had = await device.get<Home>('home'); if (had) settle(had); await quietly2(() => lib.migrate());
  jobs.start(); lib.start(); reminders.start(); folder.start(); if (sync) { if (had) void all(); } setInterval(() => void all(), 20_000);
}
// The books' readable files are written again after every start and after changes from elsewhere. Whoever made the change has already sent them.
async function quietly2(f: () => Promise<unknown>) { const before = new Set(files.dirty().map((x) => x.path)); await f(); for (const x of files.dirty()) if (!before.has(x.path)) files.sent(x.path, x.mtime); }
function settle(h: Home) {
  home = h; place = h.kind === 'folder' ? new DeviceFolder(h.handle) : h.kind === 'onedrive' ? new OneDrive(h.id, h.name) : h.kind === 'google' ? new GoogleDrive(h.id, h.name) : null;
  sync = place && new Sync(db, place, memory(disks), (f) => new parts.Db(f).close(), () => quietly(() => { for (const d of db.all('SELECT id FROM documents')) parts.lib.touch(d.id); parts.lib.flush(); parts.keys.matchAll(); }));
}
const state = () => ({ ...(sync?.state ?? { where: '', at: null, busy: false, problem: null, changed: 0 }), kind: home.kind, where: 'name' in home ? home.name : '', busy: !!sync?.state.busy || sending, problem: sync?.state.problem ?? sendProblem, waiting: files.dirty().length + files.gone().length });

// ---------- everything beside the database: books, notes, sounds
async function all() { if (!sync || sending) return; await sync.now(); if (!sync.state.problem) await exchange(); say('sync', state()); }
const inside = (p: string) => p.replace(/^\//, '');
async function exchange() {
  const p = place!; sending = true; sendProblem = null;
  try {
    for (const g of files.gone()) { await p.remove(inside(g.path)); files.forgot(g.path); }
    const { readFileSync } = await import('./shims/fs.ts'); for (const f of files.dirty()) { let d: Uint8Array; try { d = readFileSync(f.path); } catch { continue; } await p.write(inside(f.path), d); files.sent(f.path, f.mtime); }
    if (Date.now() - looked > 300_000) { await look(p); looked = Date.now(); }
  } catch (e) { sendProblem = (e as Error).message; } finally { sending = false; }
}
let looked = 0;
/** Notes what is in the shared folder, without fetching it: the books' own files, sounds, and the learner's files. */
async function look(p: Place) {
  const { path } = { path: await import('node:path') }, seen = new Set<string>(), were = files.waiting(); let whole = true;
  for (const d of db.all("SELECT * FROM documents WHERE folder IS NOT NULL AND root IS NULL AND kind<>'none'")) { const f = parts.lib.fileOf(d); seen.add(f); if (d.bytes) files.expect(f, d.bytes); }
  const walk = async (dir: string, deep: number) => { let l; try { l = await p.list(dir); } catch (e) { whole = false; throw e; } for (const x of l) { if (x.dir) { if (deep > 0) await walk(x.path, deep - 1); } else if (!/\.(tmp|part|new)$/.test(x.path)) { seen.add('/' + x.path); files.expect('/' + x.path, x.size); } } };
  await walk('data/sounds', 0); for (const r of db.all('SELECT id FROM profiles')) { const at = inside(parts.folder.dir(r.id)); await walk(`${at}/My files`, 6); await walk(`${at}/Reports`, 0); }
  if (whole) for (const w of were) if (!seen.has(w)) files.unexpect(w); void path;
}
async function fetchFile(file: string) {
  for (const f of files.away(file)) { if (!place) throw new Error('This file is in your learning folder, which is not connected to this browser.'); const d = await place.read(inside(f)); if (!d) throw Object.assign(new Error('This file is not in your learning folder any more, or has not finished copying there from your other device.'), { statusCode: 404 }); files.fill(f, d); }
}
// Which files a request is about to open.
async function bring(q: { method: string; url: string; body?: unknown }) {
  const u = new URL(q.url, 'http://x'), sound = /^\/api\/sounds\/([^/]+)$/.exec(u.pathname), doc = /^\/api\/documents\/([^/]+)\/file$/.exec(u.pathname); if (q.method === 'GET' && sound) return fetchFile('/data/sounds/' + decodeURIComponent(sound[1])); if (doc) { const d = db.one('SELECT * FROM documents WHERE id=?', doc[1]); if (d) await fetchFile(parts.lib.fileOf(d)); return; }
  if (/^\/api\/files\/(get|text|rename|delete)$/.test(u.pathname)) { let p = u.searchParams.get('path'); if (typeof q.body === 'string') try { p = JSON.parse(q.body).path; } catch { return; } const who = me(); if (p && who && !p.split(/[\\/]/).includes('..')) await fetchFile(`${parts.folder.dir(who)}/${p.replaceAll('\\', '/')}`); }
}
const me = () => { const t = /(?:^|; )sq=([^;]+)/.exec(jar)?.[1]; if (!t) return null; return db.one('SELECT profile_id p FROM logins WHERE token_hash=? AND expires_at>?', hash(t), Date.now())?.p ?? null; };
let hash: (t: string) => string;

const jobs2: Record<string, (d: any) => Promise<unknown>> = {
  async start(d) { hash = (await import('../../../server/secrets.ts')).sha; await start(d.version); return { home: home.kind, chosen: !!(await device.get('home')) }; },
  async call(q) {
    try { await bring(q); } catch (e) { return { status: (e as any).statusCode ?? 503, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ error: (e as Error).message }) }; }
    const r = await app.handle({ ...q, headers: { ...q.headers, host: 'localhost:4780', cookie: jar } }), c = r.headers['set-cookie']; if (c) { const [pair] = c.split(';'), age = /Max-Age=(\d+)/.exec(c)?.[1]; jar = age === '0' || pair.endsWith('=') ? '' : pair; await lock('jar', jar); delete r.headers['set-cookie']; } return r;
  },
  /** Connects a place. What is already in this browser and what is there are joined; nothing is replaced. */
  async use(h: Home) {
    const was = home; if (JSON.stringify({ ...was, handle: 0 }) !== JSON.stringify({ ...h, handle: 0 })) forgetAgreed(); settle(h); looked = 0; if (sync) { files.redo(); const there = await place!.stamp(SHARED); if (there) for (const x of files.dirty()) if (!/\/data\/sounds\//.test(x.path) && (await place!.stamp(inside(x.path)))) files.sent(x.path, x.mtime); await sync.now(); if (sync.state.problem) { const why = sync.state.problem; settle(was); throw new Error(why); } }
    await device.set('home', h); void all(); return state();
  },
  async again() { await all(); return state(); }, async state() { return state(); },
  /** Takes in a copy of a learning folder, chosen file by file. */
  async take(list: File[]) {
    const p = new Picked(list); if (!(await p.stamp(SHARED))) throw new Error('The file questionnaire.db was not among them. Choose the whole learning folder, or the file questionnaire.db inside its data folder.');
    const s = new Sync(db, p, { base: () => null, keep: () => {}, note: () => ({ stamp: null, hash: null, id: null }), mark: () => {}, temp: memory(disks).temp }, (f) => new parts.Db(f).close()); const d = (await p.read(SHARED))!; s.takeOnce(d); let n = 0; const { existsSync } = await import('./shims/fs.ts');
    const walk = async (dir: string) => { for (const x of await p.list(dir)) { if (x.dir) { await walk(x.path); continue; } if (/\.(tmp|part|new)$/.test(x.path) || existsSync('/' + x.path)) continue; const y = await p.read(x.path); if (y) { files.fill('/' + x.path, y); n++; } } }; for (const r of ['QnA-Built-by-apps', 'Profiles', 'data/sounds']) await walk(r); quietly(() => { for (const x of db.all('SELECT id FROM documents')) parts.lib.touch(x.id); parts.lib.flush(); }); if (home.kind === 'browser' && !(await device.get('home'))) await device.set('home', home); return { files: n, profiles: db.all('SELECT name FROM profiles').length };
  },
  /** The whole learning folder as one zip file, ready to be opened by the Windows app. */
  async copy() {
    const { Zip, ZipPassThrough } = await import('fflate'), { createReadStream } = await import('./shims/fs.ts'); parts.lib.flush(); parts.folder.flush(); const out: BlobPart[] = [], z = new Zip((e, d) => { if (e) throw e; out.push(d as BlobPart); }); const s = sync ?? new Sync(db, new Picked([]), memory(disks), () => {});
    const one = new ZipPassThrough('Suprasuta Questionnaire/' + SHARED); z.add(one); one.push(s.snapshot(), true); const left: string[] = []; for (const f of files.all()) { if (!/^\/(QnA-Built-by-apps|Profiles|data\/sounds)\//.test(f.path)) continue; if (f.away) { try { await fetchFile(f.path); } catch { left.push(f.path); continue; } } const e = new ZipPassThrough('Suprasuta Questionnaire' + f.path); z.add(e); for await (const c of createReadStream(f.path)) e.push(new Uint8Array(c)); e.push(new Uint8Array(0), true); } z.end(); return { file: new Blob(out, { type: 'application/zip' }), left };
  },
  async stop() { parts?.lib.flush(); parts?.folder.flush(); if (sync) await Promise.race([all(), new Promise((r) => setTimeout(r, 4000))]); return true; },
  /** Takes everything out of this browser. */
  async wipe() { sync = null; place = null; parts.lib.stop(); db.close(); disks.close(); await disk.wipe(); return true; },
  async size() { return { bytes: files.all().reduce((n, f) => n + (f.away ? 0 : f.size), 0) }; },
};
onmessage = async (e: MessageEvent) => { const { id, job, data } = e.data; try { postMessage({ id, ok: await jobs2[job](data) }); } catch (x) { const n = (x as Error).name; console.error(x); postMessage({ id, error: n === 'NoModificationAllowedError' || /Access Handles? cannot|createSyncAccessHandle/i.test(String(x)) ? 'BUSY' : (x as Error).message, name: (x as any).constructor?.name }); } };
