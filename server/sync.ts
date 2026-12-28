// One learning folder, many devices. Every device works on its own copy of the database and exchanges changes through the folder,
// so a folder kept in OneDrive or Google Drive never holds a database that is being written to.
//   data/questionnaire.db   the shared copy: complete, closed, and replaced in one go
// A change is found by comparing three versions of each row: mine, the folder's, and the one both last agreed on.
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA, type Db, type Row } from './db.ts';

/** A learning folder, wherever it is. Paths use "/" and start inside the folder. A stamp changes whenever the file does. */
export interface Store {
  label: string;
  stamp(path: string): Promise<string | null>;
  read(path: string): Promise<Uint8Array | null>;
  /** `was` is the stamp the file must still have (null: must not exist). Returns the new stamp, or null when someone else saved first and nothing was written. */
  write(path: string, data: Uint8Array, was?: string | null): Promise<string | null>;
  remove(path: string): Promise<void>;
  list(dir: string): Promise<{ path: string; size: number; stamp: string }[]>;
}
/** Where this device keeps the version both sides last agreed on. */
export type Note = { stamp: string | null; hash: string | null; id: string | null };
export interface Memory { base(): Uint8Array | null; keep(d: Uint8Array): void; note(): Note; mark(x: Note): void; temp(d?: Uint8Array): { file: string; read(): Uint8Array; drop(): void } }

export const SHARED = 'data/questionnaire.db';
/** Every saved copy carries its own number in its first 100 bytes. File times are too coarse to tell apart two copies saved in the same instant. */
export const MARK = [68, 72] as const, markOf = (d: Uint8Array) => [...d.subarray(...MARK)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Never leaves the device: who is signed in here, AI keys (locked to this device anyway), work in progress, and use counts. */
export const OWN = ['logins', 'api_keys', 'jobs', 'usage', 'key_here'];
const SEEN = 'INSERT OR IGNORE INTO seen VALUES(?,max(?,(SELECT coalesce(max(at),0)+1 FROM seen)))'; // always later than every other, whatever this device's clock says
const q = (n: string) => `"${n.replaceAll('"', '""')}"`;

type Shape = { name: string; cols: string[]; key: string[] };
const shapes = (db: DatabaseSync): Shape[] => (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid").all() as Row[]).map((t) => { const c = db.prepare(`PRAGMA table_info(${q(t.name)})`).all() as Row[]; return { name: t.name, cols: c.map((x) => x.name), key: c.filter((x) => x.pk).sort((a, b) => a.pk - b.pk).map((x) => x.name) }; }).filter((t) => !OWN.includes(t.name) && t.name !== 'seen' && t.key.length);
const rows = (db: DatabaseSync | null, t: Shape) => { const m = new Map<string, Row>(); if (db) for (const r of db.prepare(`SELECT ${t.cols.map(q).join(',')} FROM ${q(t.name)}`).all() as Row[]) m.set(JSON.stringify(t.key.map((k) => r[k])), r); return m; };
/** The learning itself, whatever order the file happens to hold it in. Two copies with the same digest need nothing from each other. */
const digest = (db: DatabaseSync) => { const h = createHash('sha256'); for (const t of shapes(db).sort((a, b) => (a.name < b.name ? -1 : 1))) { h.update(t.name); const m = rows(db, t); for (const k of [...m.keys()].sort()) h.update(JSON.stringify(t.cols.map((c) => m.get(k)![c]))); } return h.digest('hex'); };
const same = (a: Row | undefined, b: Row | undefined, cols: string[]) => !!a && !!b && cols.every((c) => a[c] === b[c]);

/** Both sides changed the same row. Each field changed on one side only keeps that change; where both changed it, the later or fuller one is kept. */
function blend(t: Shape, mine: Row, theirs: Row, base: Row | undefined): Row {
  if (t.name === 'schedule') { const at = (r: Row) => { try { return Date.parse(JSON.parse(r.card).last_review) || 0; } catch { return 0; } }; return at(mine) >= at(theirs) ? mine : theirs; }
  if (t.name === 'key_box') return mine.at >= theirs.at ? mine : theirs; // a locked key is one piece
  if (t.name === 'days') { try { const a = JSON.parse(mine.data), b = JSON.parse(theirs.data), o: Row = { ...b }; for (const k of Object.keys(a)) o[k] = typeof a[k] === 'number' && typeof b[k] === 'number' ? Math.max(a[k], b[k]) : (a[k] ?? b[k]); return { ...mine, data: JSON.stringify(o) }; } catch { return mine; } }
  const o: Row = {}; for (const c of t.cols) o[c] = mine[c] === theirs[c] ? mine[c] : base && mine[c] === base[c] ? theirs[c] : base && theirs[c] === base[c] ? mine[c] : base ? mine[c] : theirs[c]; return o;
}
/** Brings another copy into this one. Returns how many rows changed here. Nothing is ever deleted unless the other side deleted it and this side left it alone. */
export function merge(db: Db, theirs: DatabaseSync, base: DatabaseSync | null): number {
  const raw = db.raw; let n = 0; raw.exec('PRAGMA foreign_keys=OFF');
  try {
    db.tx(() => {
      // The same person made a profile on two devices before they were connected: the folder's profile is the one that stays.
      const known = new Set(theirs.prepare('SELECT id FROM profiles').all().map((r) => (r as Row).id)); for (const p of theirs.prepare('SELECT id, name FROM profiles').all() as Row[]) { const own = db.one('SELECT id FROM profiles WHERE name=? COLLATE NOCASE AND id<>?', p.name, p.id); if (own && !known.has(own.id) && !db.one('SELECT 1 x FROM profiles WHERE id=?', p.id)) for (const t of raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Row[]) { const c = (raw.prepare(`PRAGMA table_info(${q(t.name)})`).all() as Row[]).map((x) => x.name); if (c.includes('profile_id')) db.run(`UPDATE OR REPLACE ${q(t.name)} SET profile_id=? WHERE profile_id=?`, p.id, own.id); else if (t.name === 'profiles') db.run('UPDATE profiles SET id=? WHERE id=?', p.id, own.id); } }
      const there = new Map(shapes(theirs).map((s) => [s.name, s])), before = base ? new Map(shapes(base).map((s) => [s.name, s])) : null;
      for (const t of shapes(raw)) {
        if (!there.has(t.name)) continue; const M = rows(raw, t), T = rows(theirs, t), B = rows(before?.has(t.name) ? base : null, t);
        const put = raw.prepare(`INSERT OR REPLACE INTO ${q(t.name)}(${t.cols.map(q).join(',')}) VALUES(${t.cols.map(() => '?').join(',')})`), cut = raw.prepare(`DELETE FROM ${q(t.name)} WHERE ${t.key.map((k) => `${q(k)}=?`).join(' AND ')}`);
        for (const k of new Set([...M.keys(), ...T.keys()])) {
          const m = M.get(k), r = T.get(k), b = B.get(k); if (same(m, r, t.cols)) continue; let w: Row | null | undefined;
          if (m && r) w = b && same(m, b, t.cols) ? r : b && same(r, b, t.cols) ? m : blend(t, m, r, b); else if (r) w = b && same(r, b, t.cols) ? undefined : r; else w = b && same(m, b, t.cols) ? null : m;
          if (w === null) { cut.run(...t.key.map((c) => m![c])); n++; } else if (w && !same(w, m, t.cols)) { put.run(...t.cols.map((c) => w![c])); n++; }
        }
      }
      for (let i = 0; i < 6; i++) { const bad = raw.prepare('PRAGMA foreign_key_check').all() as Row[]; if (!bad.length) break; for (const b of bad) if (b.rowid !== null) db.run(`DELETE FROM ${q(b.table)} WHERE rowid=?`, b.rowid); } // what belonged to something deleted elsewhere
      for (const x of theirs.prepare('SELECT * FROM seen').all() as Row[]) db.run('INSERT OR IGNORE INTO seen VALUES(?,?)', x.id, x.at);
      db.run('DELETE FROM seen WHERE id NOT IN (SELECT id FROM seen ORDER BY at DESC LIMIT 500)');
    });
  } finally { raw.exec('PRAGMA foreign_keys=ON'); }
  return n;
}
export type SyncState = { where: string; at: number | null; busy: boolean; problem: string | null; changed: number };
export class Sync {
  state: SyncState; #seen = -1; #again: Promise<void> | null = null; #timer: any = null;
  db: Db; store: Store; mem: Memory; ready: (file: string) => void; told: (rows: number) => void;
  constructor(db: Db, store: Store, mem: Memory, ready: (file: string) => void, told: (rows: number) => void = () => {}) { this.db = db; this.store = store; this.mem = mem; this.ready = ready; this.told = told; this.state = { where: store.label, at: null, busy: false, problem: null, changed: 0 }; }
  #count() { return Number(this.db.one('SELECT total_changes() n')!.n); }
  /** The database as others may see it: closed, tidy, and without anything that belongs to this device alone. */
  snapshot(id = randomUUID() as string): Uint8Array { const t = this.mem.temp(); try { this.db.raw.exec(`VACUUM INTO '${t.file.replaceAll("'", "''")}'`); const c = new DatabaseSync(t.file); try { for (const n of OWN) c.exec(`DELETE FROM ${n}`); c.prepare(SEEN).run(id, Date.now()); c.exec(`PRAGMA journal_mode=DELETE; PRAGMA application_id=${parseInt(id.slice(0, 7), 16) + 1}; VACUUM`); } finally { c.close(); } return t.read(); } finally { t.drop(); } }
  #open(d: Uint8Array): { db: DatabaseSync; end(): void } {
    const t = this.mem.temp(d); let c: DatabaseSync | null = null;
    try {
      c = new DatabaseSync(t.file); const v = Number((c.prepare('PRAGMA user_version').get() as Row).user_version);
      if (v > SCHEMA) throw new Error('The learning in this folder was saved by a newer version of the app. Please update this one. Nothing was changed.'); if (String(Object.values(c.prepare('PRAGMA quick_check').get() as Row)[0]) !== 'ok') throw new Damaged();
      if (v < SCHEMA) { c.close(); c = null; this.ready(t.file); c = new DatabaseSync(t.file); } const db = c; return { db, end: () => { db.close(); t.drop(); } };
    } catch (e) { try { c?.close(); } catch { /* already closed */ } t.drop(); if (/not a database|malformed/i.test((e as Error).message)) throw new Damaged(); throw e; } // Windows removes a file only after it is closed
  }
  /** Brings in what others changed, then gives them what changed here. Safe to call at any time; calls never overlap. */
  now(): Promise<void> { return (this.#again ??= this.#go().finally(() => { this.#again = null; })); }
  async #go() {
    this.state = { ...this.state, busy: true }; const was = this.state.changed;
    try {
      for (let turn = 0; turn < 4; turn++) {
        const stamp = await this.store.stamp(SHARED); let brought = false, broken = false;
        if (stamp && stamp !== this.mem.note().stamp) {
          const d = await this.store.read(SHARED); if (!d) throw new Error('The learning file could not be read just now. It will be tried again.');
          try { this.#agree(d, stamp, ...this.#take(d)); brought = true; } catch (e) { if (!(e instanceof Damaged)) throw e; broken = true; await this.store.write(`data/backups/damaged-${Date.now()}.db`, d); }
        }
        // A second copy, made by the drive when two devices saved at the same moment.
        for (const f of (await this.store.list('data')).filter((x) => /^data\/questionnaire[^/]+\.db$/i.test(x.path) && !/before|backup/i.test(x.path))) {
          const d = await this.store.read(f.path); if (!d) continue; try { const o = this.#open(d); try { this.state.changed += merge(this.db, o.db, null); } finally { o.end(); } } catch (e) { if (!(e instanceof Damaged)) throw e; }
          await this.store.write(`data/backups/${f.path.slice(5, -3)}-${Date.now()}.db`, d); await this.store.remove(f.path); this.#seen = -1;
        }
        if (stamp && !brought && !broken && this.#seen === this.#count()) break;
        const count = this.#count(), h = digest(this.db.raw); if (stamp && !broken && h === this.mem.note().hash) { this.#seen = count; break; }
        const id = randomUUID() as string, mine = this.snapshot(id); if ((await this.store.stamp(SHARED)) !== stamp) continue; // someone saved in the meantime: bring that in first
        const now = await this.store.write(SHARED, mine, broken ? undefined : stamp); if (now === null) continue; this.#agree(mine, now, h, id); this.db.run(SEEN, id, Date.now()); this.#seen = count + 1; break;
      }
      this.state = { ...this.state, busy: false, problem: null, at: Date.now() };
    } catch (e) { this.state = { ...this.state, busy: false, problem: (e as Error).message }; }
    if (this.state.changed > was) this.told(this.state.changed - was);
  }
  /** Merges the folder's copy in and returns its digest. A file from version 1.8 or earlier still holds AI keys and sign-ins, so it never counts as up to date and is written again without them. */
  #take(d: Uint8Array): [string, string | null] { const o = this.#open(d); try { const ids = (o.db.prepare('SELECT id FROM seen ORDER BY at DESC').all() as Row[]).map((r) => r.id as string), mine = this.mem.note().id;
    // What was agreed last can only tell what was deleted if the folder's copy was made after it. If two devices saved at the same moment it was not, and then nothing is taken as deleted.
    const old = mine && ids.includes(mine) ? this.mem.base() : null; let b: { db: DatabaseSync; end(): void } | null = null; try { b = old && this.#open(old); } catch { b = null; } try { this.state.changed += merge(this.db, o.db, b?.db ?? null); } finally { b?.end(); } return [OWN.some((t) => o.db.prepare(`SELECT 1 FROM ${t} LIMIT 1`).get()) ? 'holds things that belong to one device' : digest(o.db), ids[0] ?? null]; } finally { o.end(); } }
  /** Brings in a copy once, without connecting to where it came from. */
  takeOnce(d: Uint8Array) { this.#take(d); }
  #agree(d: Uint8Array, stamp: string | null, hash: string, id: string | null) { this.mem.keep(d); this.mem.mark({ stamp, hash, id }); }
  start(ms = 15_000) { this.#timer ??= setInterval(() => void this.now(), ms); this.#timer?.unref?.(); }
  async stop() { if (this.#timer) clearInterval(this.#timer); this.#timer = null; await this.#again; await this.now(); }
}
class Damaged extends Error {}
