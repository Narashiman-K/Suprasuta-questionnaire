// The learning folder as an ordinary folder on this computer, and this device's own memory of it.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { MARK, type Memory, type Store } from './sync.ts';

export class FolderStore implements Store {
  root: string; label: string; #skip: string; /** `skip` is for a data folder with another name, which only tests use. */ constructor(root: string, skip = '') { this.root = root; this.label = root; this.#skip = skip; }
  #at(p: string) { return path.join(this.root, ...(this.#skip && (p + '/').startsWith(this.#skip) ? p.slice(this.#skip.length) : p).split('/').filter(Boolean)); }
  async stamp(p: string) { return this.#stamp(this.#at(p)); }
  #stamp(f: string) { try { const s = statSync(f); if (!f.includes('.db')) return `${Math.round(s.mtimeMs)}-${s.size}`; const h = openSync(f, 'r'), b = Buffer.alloc(MARK[1] - MARK[0]); try { readSync(h, b, 0, b.length, MARK[0]); } finally { closeSync(h); } return `${Math.round(s.mtimeMs)}-${s.size}-${b.toString('hex')}`; } catch (e) { if (['EPERM', 'EBUSY', 'EACCES'].includes((e as any).code)) throw new Error('The learning folder is busy just now. It will be tried again.'); return null; } }
  async read(p: string) { try { return readFileSync(this.#at(p)); } catch { return null; } }
  // Written beside the old file, made sure of, then swapped in, so nobody ever sees half a file.
  async write(p: string, d: Uint8Array, was?: string | null) { if (was !== undefined && (await this.stamp(p)) !== was) return null; const to = this.#at(p), tmp = `${to}.${process.pid}.new`; mkdirSync(path.dirname(to), { recursive: true }); const h = openSync(tmp, 'w'); try { writeFileSync(h, d); fsyncSync(h); } finally { closeSync(h); } const mine = this.#stamp(tmp); for (let i = 0; ; i++) try { renameSync(tmp, to); break; } catch (e) { if (i > 9 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as any).code)) { rmSync(tmp, { force: true }); throw e; } await new Promise((r) => setTimeout(r, 200)); } return mine; } // taken before the swap, so another device's copy arriving right after is never mistaken for this one
  async remove(p: string) { rmSync(this.#at(p), { force: true }); }
  async list(dir: string) { try { return readdirSync(this.#at(dir), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => { const s = statSync(path.join(this.#at(dir), f.name)); return { path: `${dir}/${f.name}`, size: s.size, stamp: `${Math.round(s.mtimeMs)}-${s.size}` }; }); } catch { return []; } }
}
export function diskMemory(dir: string): Memory {
  mkdirSync(dir, { recursive: true }); const base = path.join(dir, 'agreed.db'), note = path.join(dir, 'agreed.json'); let n = 0;
  return { base: () => (existsSync(base) ? readFileSync(base) : null), keep: (d) => { writeFileSync(base + '.new', d); renameSync(base + '.new', base); }, note: () => { try { return JSON.parse(readFileSync(note, 'utf8')); } catch { return { stamp: null, hash: null, id: null }; } }, mark: (x) => { writeFileSync(note + '.new', JSON.stringify(x)); renameSync(note + '.new', note); },
    temp: (d) => { const file = path.join(dir, `temp-${process.pid}-${Date.now()}-${n++}.db`), drop = () => { for (const x of ['', '-wal', '-shm', '-journal']) rmSync(file + x, { force: true }); }; if (d) writeFileSync(file, d); return { file, read: () => readFileSync(file), drop }; } };
}
