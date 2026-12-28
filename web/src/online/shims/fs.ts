// Files for the web version. The app's server expects an ordinary disk; here that disk is one SQLite file in the browser's private storage.
// It also remembers what still has to be sent to the learner's own folder or cloud drive (dirty), and what is there but not fetched yet (away).
import path from 'node:path';
import { Buffer } from 'buffer';

type Sql = { exec(s: string): unknown; prepare(s: string): { get(...p: any[]): any; all(...p: any[]): any[]; run(...p: any[]): any } };
const PIECE = 1 << 20;
let db: Sql; let quiet = 0;
const virtual = new Map<string, string>();
export function mount(d: Sql, fixed: Record<string, string> = {}) {
  db = d; for (const [k, v] of Object.entries(fixed)) virtual.set(k, v);
  db.exec(`CREATE TABLE IF NOT EXISTS f(id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, up TEXT NOT NULL, dir INTEGER NOT NULL, size INTEGER NOT NULL DEFAULT 0, mtime INTEGER NOT NULL, dirty INTEGER NOT NULL DEFAULT 0, away INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS f_up ON f(up); CREATE INDEX IF NOT EXISTS f_dirty ON f(dirty) WHERE dirty=1; CREATE TABLE IF NOT EXISTS c(id INTEGER NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id, n)); CREATE TABLE IF NOT EXISTS gone(path TEXT PRIMARY KEY, dir INTEGER NOT NULL);
    INSERT OR IGNORE INTO f(path, up, dir, mtime) VALUES('/', '', 1, 0);`);
}
const fail = (code: string, p: string) => Object.assign(new Error(`${code}: ${p}`), { code });
const norm = (p: unknown) => { const x = path.resolve('/', String(p)); return x.length > 1 ? x.replace(/\/$/, '') : x; };
const row = (p: string) => db.prepare('SELECT * FROM f WHERE path=?').get(p) as { id: number; path: string; dir: number; size: number; mtime: number; dirty: number; away: number } | undefined;
const must = (p: string) => { const r = row(p); if (!r) throw fail('ENOENT', p); return r; };
const tx = <T>(f: () => T): T => { db.exec('SAVEPOINT s'); try { const r = f(); db.exec('RELEASE s'); return r; } catch (e) { db.exec('ROLLBACK TO s; RELEASE s'); throw e; } };
/** Kept in step with the learner's folder: books, profile folders and sounds. Temporary and private files are not. */
export const shared = (p: string) => /^\/(QnA-Built-by-apps|Profiles|data\/sounds)\/./.test(p) && !/\.(tmp|part|new)$/.test(p) && !/\/\.suprasuta-test/.test(p);
/** Changes made inside are not sent anywhere: they came from the shared folder, or another device writes the same. */
export function quietly<T>(f: () => T): T { quiet++; try { return f(); } finally { quiet--; } }
const mark = (p: string) => (shared(p) && !quiet ? 1 : 0);
const bytes = (d: unknown): Uint8Array => (typeof d === 'string' ? new TextEncoder().encode(d) : d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new TextEncoder().encode(String(d)));
const gone = (p: string, dir: number) => { if (shared(p) && !quiet) db.prepare('INSERT OR REPLACE INTO gone VALUES(?,?)').run(p, dir); };
const tree = (p: string) => db.prepare("SELECT * FROM f WHERE path=? OR substr(path,1,?)=? ORDER BY length(path)").all(p, p.length + 1, p + '/') as NonNullable<ReturnType<typeof row>>[];

const stats = (r: { dir: number; size: number; mtime: number }) => ({ size: r.size, mtimeMs: r.mtime, mtime: new Date(r.mtime), isDirectory: () => !!r.dir, isFile: () => !r.dir, isSymbolicLink: () => false });
export const existsSync = (p: string) => { const x = norm(p); return virtual.has(x) || !!row(x); };
export const statSync = (p: string) => { const x = norm(p); return virtual.has(x) ? stats({ dir: 0, size: virtual.get(x)!.length, mtime: 0 }) : stats(must(x)); };
export const lstatSync = statSync;
export const realpathSync = (p: string) => { const x = norm(p); must(x); return x; };
export function mkdirSync(p: string, o?: { recursive?: boolean }) {
  const x = norm(p), r = row(x); if (r) { if (o?.recursive && r.dir) return; throw fail('EEXIST', x); } const up = path.dirname(x), u = row(up);
  if (!u) { if (!o?.recursive) throw fail('ENOENT', up); mkdirSync(up, o); } else if (!u.dir) throw fail('ENOTDIR', up);
  db.prepare('INSERT INTO f(path, up, dir, mtime) VALUES(?,?,1,?)').run(x, up, Date.now()); db.prepare('DELETE FROM gone WHERE path=?').run(x);
}
export function readdirSync(p: string, o?: { withFileTypes?: boolean }): any[] { const x = norm(p); if (!must(x).dir) throw fail('ENOTDIR', x); const l = db.prepare('SELECT path, dir, size, mtime FROM f WHERE up=? ORDER BY path').all(x) as any[]; return l.map((r) => { const name = path.basename(r.path); return o?.withFileTypes ? { name, ...stats(r) } : name; }); }
function make(p: string, flag?: string): number {
  const x = norm(p), r = row(x); if (r?.dir) throw fail('EISDIR', x); if (r && flag === 'wx') throw fail('EEXIST', x); if (!row(path.dirname(x))?.dir) throw fail('ENOENT', x);
  db.prepare('DELETE FROM gone WHERE path=?').run(x); if (r) { db.prepare('DELETE FROM c WHERE id=?').run(r.id); db.prepare('UPDATE f SET size=0, mtime=?, dirty=max(dirty,?), away=0 WHERE id=?').run(Date.now(), mark(x), r.id); return r.id; }
  db.prepare('INSERT INTO f(path, up, dir, mtime, dirty) VALUES(?,?,0,?,?)').run(x, path.dirname(x), Date.now(), mark(x)); return row(x)!.id;
}
/** Adds to a file in even pieces, so that any part of a 300 MB book can be read without the rest. */
class Writer {
  #id: number; #n = 0; #part = new Uint8Array(PIECE); #at = 0; #size = 0;
  constructor(p: string, flag?: string) { this.#id = make(p, flag); }
  write(d: unknown) { const b = bytes(d); for (let i = 0; i < b.length;) { const k = Math.min(PIECE - this.#at, b.length - i); this.#part.set(b.subarray(i, i + k), this.#at); this.#at += k; i += k; if (this.#at === PIECE) this.#flush(); } }
  #flush() { if (!this.#at) return; db.prepare('INSERT INTO c VALUES(?,?,?)').run(this.#id, this.#n++, this.#part.slice(0, this.#at)); this.#size += this.#at; this.#at = 0; }
  end() { this.#flush(); db.prepare('UPDATE f SET size=?, mtime=? WHERE id=?').run(this.#size, Date.now(), this.#id); }
}
function read(p: string, from = 0, to = Infinity): Buffer {
  const x = norm(p), v = virtual.get(x); if (v !== undefined) return Buffer.from(v); const r = must(x); if (r.dir) throw fail('EISDIR', x); if (r.away) throw fail('EAWAY', x);
  const end = Math.min(to, r.size), out = Buffer.alloc(Math.max(0, end - from)); for (let n = Math.floor(from / PIECE), at = 0; at < out.length; n++) { const d = db.prepare('SELECT data FROM c WHERE id=? AND n=?').get(r.id, n).data as Uint8Array, s = from + at - n * PIECE, k = Math.min(d.length - s, out.length - at); out.set(d.subarray(s, s + k), at); at += k; } return out;
}
export const readFileSync = (p: string, e?: any): any => { const b = read(p); return e === undefined || e === null || (typeof e === 'object' && !e.encoding) ? b : new TextDecoder('utf-8', { ignoreBOM: true }).decode(b); };
export function writeFileSync(p: string, d: unknown, o?: any) { tx(() => { const w = new Writer(p, o?.flag); w.write(d); w.end(); }); }
export function copyFileSync(a: string, b: string) { const n = must(norm(a)).size; tx(() => { const w = new Writer(b); for (let i = 0; i < n; i += PIECE) w.write(read(a, i, i + PIECE)); w.end(); }); }
export function renameSync(a: string, b: string) {
  const x = norm(a), y = norm(b), r = must(x); if (x === y) return; if (!row(path.dirname(y))?.dir) throw fail('ENOENT', y); if (y.startsWith(x + '/')) throw fail('EINVAL', y); const there = row(y);
  // A finished file swapped in over the same words is no change, so it is not sent again.
  if (there && !there.dir && !r.dir && !there.away && there.size === r.size && r.size < 4_000_000 && Buffer.compare(read(x) as any, read(y) as any) === 0) { drop(x); return; }
  tx(() => { if (there) { if (there.dir && (r.dir ? readdirSync(y).length : true)) throw fail('ENOTEMPTY', y); drop(y); }
    for (const t of tree(x)) { const to = y + t.path.slice(x.length); gone(t.path, t.dir); db.prepare('UPDATE f SET path=?, up=?, dirty=? WHERE id=?').run(to, path.dirname(to), t.dir ? 0 : Math.max(mark(to), 0), t.id); db.prepare('DELETE FROM gone WHERE path=?').run(to); } });
}
function drop(p: string) { for (const t of tree(p).reverse()) { db.prepare('DELETE FROM c WHERE id=?').run(t.id); db.prepare('DELETE FROM f WHERE id=?').run(t.id); } }
export function rmSync(p: string, o?: { recursive?: boolean; force?: boolean }) { const x = norm(p), r = row(x); if (!r) { if (o?.force) return; throw fail('ENOENT', x); } if (r.dir && !o?.recursive) throw fail('EISDIR', x); tx(() => { gone(x, r.dir); drop(x); }); }
export const chmodSync = () => {};
export function createReadStream(p: string, o: { start?: number; end?: number } = {}) { const n = statSync(p).size, from = o.start ?? 0, to = o.end === undefined ? n : Math.min(n, o.end + 1); return { file: p, async *[Symbol.asyncIterator]() { for (let i = from; i < to; i += PIECE) yield read(p, i, Math.min(to, i + PIECE)); } }; }
export const createWriteStream = (p: string, o: { flags?: string } = {}) => new Writer(p, o.flags);

// ---------- for sync only
export const files = {
  dirty: () => db.prepare('SELECT path, size, mtime FROM f WHERE dirty=1 AND away=0 ORDER BY path').all() as { path: string; size: number; mtime: number }[],
  sent: (p: string, mtime: number) => { db.prepare('UPDATE f SET dirty=0 WHERE path=? AND mtime=?').run(p, mtime); },
  gone: () => db.prepare('SELECT path, dir FROM gone ORDER BY length(path)').all() as { path: string; dir: number }[],
  forgot: (p: string) => { db.prepare('DELETE FROM gone WHERE path=?').run(p); },
  /** There is such a file in the shared folder. It is fetched when somebody opens it. */
  expect: (p: string, size: number) => { const x = norm(p); if (row(x) || db.prepare('SELECT 1 y FROM gone WHERE path=?').get(x)) return; quietly(() => mkdirSync(path.dirname(x), { recursive: true })); db.prepare('INSERT INTO f(path, up, dir, size, mtime, away) VALUES(?,?,0,?,?,1)').run(x, path.dirname(x), size, Date.now()); },
  /** It is no longer in the shared folder, and was never fetched here. */
  unexpect: (p: string) => { const r = row(norm(p)); if (r?.away) drop(r.path); },
  away: (p: string) => tree(norm(p)).filter((r) => r.away).map((r) => r.path),
  waiting: () => db.prepare('SELECT path FROM f WHERE away=1').all().map((r) => r.path as string),
  fill: (p: string, d: Uint8Array) => quietly(() => writeFileSync(p, d)),
  redo: () => { for (const r of db.prepare('SELECT path FROM f WHERE dir=0 AND away=0').all()) if (shared(r.path)) db.prepare('UPDATE f SET dirty=1 WHERE path=?').run(r.path); },
  all: () => db.prepare('SELECT path, size, away FROM f WHERE dir=0').all() as { path: string; size: number; away: number }[],
};
export default { existsSync, statSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, renameSync, rmSync, createReadStream, createWriteStream };
