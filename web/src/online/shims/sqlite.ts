// node:sqlite for the browser: the official SQLite, compiled for the web, storing into this site's private storage (OPFS).
import init from '@sqlite.org/sqlite-wasm';
import { Buffer } from 'buffer';
let api: any, pool: any;
export async function ready() { (globalThis as any).sqlite3ApiConfig = { disable: { vfs: { opfs: true, 'opfs-wl': true, kvvfs: true } } }; api = await init(); pool = await api.installOpfsSAHPoolVfs({ name: 'sq', directory: '/sq-learning', initialCapacity: 24 }); await pool.reserveMinimumCapacity(24); return pool; }
export const disk = { read: (f: string): Uint8Array => pool.exportFile(f), write: (f: string, d: Uint8Array) => { pool.importDb(f, d); }, drop: (f: string) => { try { pool.unlink(f); } catch { /* was not there */ } }, names: (): string[] => pool.getFileNames(), wipe: () => pool.wipeFiles() };
const KEEP = 80;
export class DatabaseSync {
  #db: any; #st = new Map<string, any>();
  constructor(file: string) { this.#db = file === ':memory:' ? new api.oo1.DB(':memory:') : new pool.OpfsSAHPoolDb(file.startsWith('/') ? file : '/' + file); }
  exec(sql: string) { this.#clear(); this.#db.exec(sql); }
  // Prepared statements are kept and reused. Before anything that changes tables they are let go.
  #clear() { for (const s of this.#st.values()) s.finalize(); this.#st.clear(); }
  #get(sql: string) { let s = this.#st.get(sql); if (s) this.#st.delete(sql); else { s = this.#db.prepare(sql); if (this.#st.size >= KEEP) { const [k, o] = this.#st.entries().next().value!; o.finalize(); this.#st.delete(k); } } this.#st.set(sql, s); return s; }
  prepare(sql: string) {
    const go = <T>(p: any[], f: (s: any) => T): T => { const s = this.#get(sql); try { if (s.parameterCount) { if (p.length !== s.parameterCount && p.length > s.parameterCount) throw new Error('Too many values for this statement'); s.bind(p.map((v) => (v === undefined ? null : v))); } return f(s); } finally { s.reset(true); } };
    const row = (s: any) => { const o: any = {}, n = s.getColumnNames(), v = s.get([]); for (let i = 0; i < n.length; i++) o[n[i]] = typeof v[i] === 'bigint' ? Number(v[i]) : v[i] instanceof Uint8Array ? Buffer.from(v[i]) : v[i]; return o; };
    return { get: (...p: any[]) => go(p, (s) => (s.step() ? row(s) : undefined)), all: (...p: any[]) => go(p, (s) => { const l: any[] = []; while (s.step()) l.push(row(s)); return l; }), run: (...p: any[]) => go(p, (s) => { while (s.step()); return { changes: this.#db.changes(), lastInsertRowid: 0 }; }) };
  }
  close() { this.#clear(); this.#db.close(); }
}
export type SQLInputValue = null | number | bigint | string | Uint8Array;
