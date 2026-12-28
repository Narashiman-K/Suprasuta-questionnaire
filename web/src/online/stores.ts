// The learner's own folder, in the three places a browser can reach: a folder on this device, OneDrive, and Google Drive.
import { MARK, markOf, type Store } from '../../../server/sync.ts';
import { type Cloud, NAMES, SignInNeeded, ticket } from './ticket.ts';
export type Entry = { path: string; size: number; stamp: string; dir?: boolean };
export interface Place extends Store { list(dir: string): Promise<Entry[]> }
export class NoFolderAccess extends Error { constructor() { super('This page may no longer open your folder. Press “Allow access” to carry on. Your work is safe on this device.'); } }
const cut = (p: string): [string[], string] => { const x = p.split('/').filter(Boolean); return [x.slice(0, -1), x.at(-1)!]; };

export class DeviceFolder implements Place {
  label: string; #h: FileSystemDirectoryHandle; constructor(h: FileSystemDirectoryHandle) { this.#h = h; this.label = h.name; }
  async #try<T>(f: () => Promise<T>, none: T): Promise<T> { try { return await f(); } catch (e) { const n = (e as DOMException).name; if (n === 'NotFoundError' || n === 'TypeMismatchError') return none; if (n === 'NotAllowedError' || n === 'SecurityError') throw new NoFolderAccess(); throw e; } }
  async #dir(parts: string[], create = false) { let d = this.#h; for (const p of parts) d = await d.getDirectoryHandle(p, { create }); return d; }
  #file(p: string) { return this.#try(async () => { const [d, n] = cut(p); return await (await (await this.#dir(d)).getFileHandle(n)).getFile(); }, null); }
  async stamp(p: string) { const f = await this.#file(p); return f && `${f.lastModified}-${f.size}${p.endsWith('.db') ? '-' + markOf(new Uint8Array(await this.#try(() => f.slice(0, MARK[1]).arrayBuffer(), new ArrayBuffer(0)))) : ''}`; }
  async read(p: string) { const f = await this.#file(p); return f && new Uint8Array(await f.arrayBuffer()); }
  // The browser writes to a hidden copy and swaps it in on close, so a half-written file never appears.
  async write(p: string, data: Uint8Array, was?: string | null) { if (was !== undefined && (await this.stamp(p)) !== was) return null; await this.#try(async () => { const [d, n] = cut(p), h = await (await this.#dir(d, true)).getFileHandle(n, { create: true }), w = await h.createWritable(); try { await w.write(data as BufferSource); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; } }, undefined); const now = await this.stamp(p); return p.endsWith('.db') && !now?.endsWith('-' + markOf(data)) ? null : now; } // another device's copy landed on top: it is read and joined next
  async remove(p: string) { await this.#try(async () => { const [d, n] = cut(p); await (await this.#dir(d)).removeEntry(n, { recursive: true }); }, undefined); }
  list(dir: string): Promise<Entry[]> { return this.#try(async () => { const out: Entry[] = []; for await (const h of (await this.#dir(dir.split('/').filter(Boolean)) as any).values()) { if (h.kind === 'directory') out.push({ path: `${dir}/${h.name}`, size: 0, stamp: '', dir: true }); else { const f = await h.getFile(); out.push({ path: `${dir}/${h.name}`, size: f.size, stamp: `${f.lastModified}-${f.size}` }); } } return out; }, []); }
}

/** One request to a cloud drive: with a ticket that works, patient when the service asks to slow down, and with a limit on waiting. */
async function ask(cloud: Cloud, url: string, init: RequestInit = {}, bare = false): Promise<Response> {
  for (let i = 0, stale = false, tried = false; ; i++) {
    const h = new Headers(init.headers); if (!bare) h.set('authorization', `Bearer ${await ticket(cloud, stale)}`); stale = false; let r: Response;
    try { r = await fetch(url, { ...init, headers: h, signal: AbortSignal.timeout(300_000) }); } catch { if (i < 2) { await new Promise((ok) => setTimeout(ok, 1000 * (i + 1))); continue; } throw new Error(`${NAMES[cloud]} cannot be reached just now. Your work is safe on this device.`); }
    if (r.status === 401 && !bare) { if (!tried) { stale = tried = true; continue; } throw new SignInNeeded(cloud); } if ((r.status === 429 || r.status >= 500) && i < 4) { await new Promise((ok) => setTimeout(ok, Math.min(60, Number(r.headers.get('retry-after')) || 2 ** i) * 1000)); continue; }
    return r;
  }
}
const bad = async (cloud: Cloud, r: Response): Promise<never> => { const m = await r.json().then((j) => j.error?.message).catch(() => ''); throw new Error(r.status === 507 || /storage quota/i.test(m) ? `Your ${NAMES[cloud]} is full, so changes stay on this device until there is room.` : `${NAMES[cloud]} answered: ${m || r.status}`); };
const PIECE = 32 * 320 * 1024; // both services want even pieces; this suits both
async function pieces(cloud: Cloud, url: string, d: Uint8Array): Promise<Response> { let r!: Response; for (let i = 0; i < d.length || i === 0; i += PIECE) { const to = Math.min(d.length, i + PIECE); r = await ask(cloud, url, { method: 'PUT', headers: { 'content-range': `bytes ${i}-${to - 1}/${d.length}` }, body: d.slice(i, to) as BodyInit }, true); if (!r.ok && r.status !== 308) return r; } return r; }

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive';
const enc = (p: string) => p.split('/').map(encodeURIComponent).join('/');
export type Folder = { id: string; name: string; path: string; learning: boolean };
export class OneDrive implements Place {
  label: string; #id: string; constructor(id: string, label: string) { this.#id = id; this.label = label; }
  #u(p: string, tail = '') { return `${GRAPH}/items/${this.#id}:/${enc(p)}${tail && ':' + tail}`; }
  async #item(p: string) { const r = await ask('onedrive', this.#u(p)); if (r.status === 404) return null; if (!r.ok) await bad('onedrive', r); return r.json(); }
  async stamp(p: string) { return (await this.#item(p))?.eTag ?? null; }
  async read(p: string) { const x = await this.#item(p), u = x?.['@microsoft.graph.downloadUrl']; if (!u) return null; const r = await ask('onedrive', u, {}, true); if (!r.ok) await bad('onedrive', r); return new Uint8Array(await r.arrayBuffer()); }
  async write(p: string, d: Uint8Array, was?: string | null) {
    if (was === undefined && d.length < 4_000_000) { const r = await ask('onedrive', this.#u(p, '/content'), { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: d as BodyInit }); if (!r.ok) await bad('onedrive', r); return (await r.json()).eTag; }
    const s = await ask('onedrive', this.#u(p, '/createUploadSession'), { method: 'POST', headers: { 'content-type': 'application/json', ...(was ? { 'if-match': was } : {}) }, body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': was === null ? 'fail' : 'replace' } }) }); if ([409, 412].includes(s.status)) return null; if (!s.ok) await bad('onedrive', s);
    const u = (await s.json()).uploadUrl; if (was && (await this.stamp(p)) !== was) { await ask('onedrive', u, { method: 'DELETE' }, true).catch(() => {}); return null; } const r = await pieces('onedrive', u, d); if ([409, 412].includes(r.status)) return null; if (!r.ok) await bad('onedrive', r); return (await r.json()).eTag;
  }
  async remove(p: string) { const r = await ask('onedrive', this.#u(p), { method: 'DELETE' }); if (!r.ok && r.status !== 404) await bad('onedrive', r); }
  async list(dir: string): Promise<Entry[]> { return (await OneDrive.children(this.#u(dir, '/children?$top=200'))).map((x) => ({ path: `${dir}/${x.name}`, size: x.size ?? 0, stamp: x.eTag, dir: !!x.folder })); }
  static async children(u: string) { const out: any[] = []; for (let n: string | undefined = u; n;) { const r = await ask('onedrive', n); if (r.status === 404) return []; if (!r.ok) await bad('onedrive', r); const j: any = await r.json(); out.push(...j.value); n = j['@odata.nextLink']; } return out; }
  static async folders(id = 'root', path = ''): Promise<Folder[]> { return (await OneDrive.children(`${GRAPH}/items/${id}/children?$top=200`)).filter((x) => x.folder).map((x) => ({ id: x.id, name: x.name, path: path ? `${path}/${x.name}` : x.name, learning: false })); }
  static async holds(id: string) { const r = await ask('onedrive', `${GRAPH}/items/${id}:/data/questionnaire.db`); return r.ok; }
  /** Folders that already hold learning, wherever they are in the drive. */
  static async find(): Promise<Folder[]> { const r = await ask('onedrive', `${GRAPH}/root/search(q='questionnaire.db')?$top=50`); if (!r.ok) return []; const out: Folder[] = []; for (const x of (await r.json()).value) if (x.name === 'questionnaire.db' && x.parentReference?.id) { const d = await ask('onedrive', `${GRAPH}/items/${x.parentReference.id}`).then((y) => (y.ok ? y.json() : null)); if (d?.name === 'data' && d.parentReference?.id) { const h = await ask('onedrive', `${GRAPH}/items/${d.parentReference.id}`).then((y) => (y.ok ? y.json() : null)); if (h && !out.some((o) => o.id === h.id)) out.push({ id: h.id, name: h.name, path: decodeURIComponent((h.parentReference?.path ?? '').split('root:')[1] ?? '').replace(/^\//, '').concat('/', h.name).replace(/^\//, ''), learning: true }); } } return out; }
  static async make(name: string, id = 'root'): Promise<Folder> { const r = await ask('onedrive', `${GRAPH}/items/${id}/children`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }) }); if (r.status === 409) { const had = (await OneDrive.folders(id)).find((f) => f.name.toLowerCase() === name.toLowerCase()); if (had) return had; } if (!r.ok) await bad('onedrive', r); const j = await r.json(); return { id: j.id, name: j.name, path: j.name, learning: false }; }
}

const DRIVE = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files', DIR = 'application/vnd.google-apps.folder', FIELDS = 'id,name,size,mimeType,md5Checksum,modifiedTime,createdTime,parents';
type G = { id: string; name: string; size?: string; mimeType: string; md5Checksum?: string; modifiedTime: string; createdTime: string; parents?: string[] };
export class GoogleDrive implements Place {
  label: string; #root: string; #dirs = new Map<string, string>(); constructor(id: string, label: string) { this.#root = id; this.label = label; }
  static async query(q: string): Promise<G[]> { const out: G[] = []; let t = ''; do { const r = await ask('google', `${DRIVE}?${new URLSearchParams({ q: `${q} and trashed=false`, fields: `nextPageToken,files(${FIELDS})`, pageSize: '1000', orderBy: 'createdTime', ...(t ? { pageToken: t } : {}) })}`); if (!r.ok) await bad('google', r); const j: any = await r.json(); out.push(...j.files); t = j.nextPageToken ?? ''; } while (t); return out; }
  static q = (s: string) => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
  async #dir(parts: string[], create = false): Promise<string | null> { let id = this.#root, at = ''; for (const p of parts) { at += '/' + p; let n = this.#dirs.get(at); if (!n) { n = (await GoogleDrive.query(`name=${GoogleDrive.q(p)} and ${GoogleDrive.q(id)} in parents and mimeType='${DIR}'`))[0]?.id; if (!n && !create) return null; n ??= (await GoogleDrive.make(p, id)).id; this.#dirs.set(at, n); } id = n; } return id; }
  // Google allows several files with one name. The oldest is the real one; the others are offered as second copies.
  async #all(p: string): Promise<G[]> { const [d, n] = cut(p), id = await this.#dir(d); return id ? GoogleDrive.query(`name=${GoogleDrive.q(n)} and ${GoogleDrive.q(id)} in parents`) : []; }
  async #item(p: string): Promise<G | undefined> { const m = /^(.*) \(copy ([\w-]+)\)(\.\w+)$/.exec(p); if (m) return (await this.#all(m[1] + m[3])).find((x) => x.id === m[2]); return (await this.#all(p))[0]; }
  #mark = (g: G) => `${g.id}-${g.md5Checksum}`;
  async stamp(p: string) { const g = await this.#item(p); return g ? this.#mark(g) : null; }
  async read(p: string) { const g = await this.#item(p); if (!g) return null; const r = await ask('google', `${DRIVE}/${g.id}?alt=media`); if (!r.ok) await bad('google', r); return new Uint8Array(await r.arrayBuffer()); }
  async write(p: string, d: Uint8Array, was?: string | null) {
    const [dir, name] = cut(p), had = await this.#item(p); if (was !== undefined && (had ? this.#mark(had) : null) !== was) return null;
    const s = await ask('google', `${UP}${had ? '/' + had.id : ''}?uploadType=resumable&fields=${FIELDS}`, { method: had ? 'PATCH' : 'POST', headers: { 'content-type': 'application/json', 'x-upload-content-type': 'application/octet-stream' }, body: JSON.stringify(had ? {} : { name, parents: [await this.#dir(dir, true)] }) }); if (!s.ok) await bad('google', s);
    const to = s.headers.get('location'); if (!to) throw new Error('Google Drive did not accept the file.'); const r = d.length ? await pieces('google', to, d) : await ask('google', to, { method: 'PUT', body: new Uint8Array(0) }, true); if (!r.ok) await bad('google', r); return this.#mark(await r.json());
  }
  async remove(p: string) { const g = await this.#item(p); this.#dirs.clear(); if (!g) return; const r = await ask('google', `${DRIVE}/${g.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"trashed":true}' }); if (!r.ok && r.status !== 404) await bad('google', r); }
  async list(dir: string): Promise<Entry[]> { const id = await this.#dir(dir.split('/').filter(Boolean)); if (!id) return []; const seen = new Set<string>(); return (await GoogleDrive.query(`${GoogleDrive.q(id)} in parents`)).map((g) => { const twice = seen.has(g.name); seen.add(g.name); return { path: `${dir}/${twice ? g.name.replace(/(\.\w+)?$/, ` (copy ${g.id})$1`) : g.name}`, size: Number(g.size ?? 0), stamp: this.#mark(g), dir: g.mimeType === DIR }; }); }
  static async folders(id = 'root', path = ''): Promise<Folder[]> { return (await GoogleDrive.query(`${id === 'root' ? "'root'" : GoogleDrive.q(id)} in parents and mimeType='${DIR}'`)).map((g) => ({ id: g.id, name: g.name, path: path ? `${path}/${g.name}` : g.name, learning: false })); }
  static async holds(id: string) { return !!(await new GoogleDrive(id, '').stamp('data/questionnaire.db')); }
  static async find(): Promise<Folder[]> { const out: Folder[] = [], one = async (id?: string): Promise<G | null> => { if (!id) return null; const r = await ask('google', `${DRIVE}/${id}?fields=${FIELDS}`); return r.ok ? r.json() : null; }; for (const f of await GoogleDrive.query("name='questionnaire.db'")) { const d = await one(f.parents?.[0]), h = d?.name === 'data' ? await one(d.parents?.[0]) : null; if (h && !out.some((o) => o.id === h.id)) out.push({ id: h.id, name: h.name, path: h.name, learning: true }); } return out; }
  static async make(name: string, id = 'root'): Promise<Folder> { const r = await ask('google', `${DRIVE}?fields=${FIELDS}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: DIR, parents: [id] }) }); if (!r.ok) await bad('google', r); const j = await r.json(); return { id: j.id, name: j.name, path: j.name, learning: false }; }
}
/** Files the learner picked by hand, for browsers that cannot open a folder. It is read once and never written to. */
export class Picked implements Place {
  label = 'the files you chose'; #f = new Map<string, File>();
  constructor(list: File[]) { const rel = (f: File) => (f.webkitRelativePath || f.name).replaceAll('\\', '/'), main = list.map(rel).find((p) => /(^|\/)data\/questionnaire\.db$/.test(p)), cutAt = main ? main.length - 'data/questionnaire.db'.length : 0; for (const f of list) { const p = rel(f); if (main ? p.startsWith(main.slice(0, cutAt)) : p === 'questionnaire.db') this.#f.set(main ? p.slice(cutAt) : 'data/questionnaire.db', f); } }
  async stamp(p: string) { const f = this.#f.get(p); return f ? `${f.lastModified}-${f.size}` : null; }
  async read(p: string) { const f = this.#f.get(p); return f ? new Uint8Array(await f.arrayBuffer()) : null; }
  async write() { return null; } async remove() {}
  async list(dir: string): Promise<Entry[]> { const out = new Map<string, Entry>(); for (const [p, f] of this.#f) if (p.startsWith(dir + '/')) { const r = p.slice(dir.length + 1), i = r.indexOf('/'), n = `${dir}/${i < 0 ? r : r.slice(0, i)}`; out.set(n, i < 0 ? { path: n, size: f.size, stamp: `${f.lastModified}-${f.size}` } : { path: n, size: 0, stamp: '', dir: true }); } return [...out.values()]; }
}
