// AI keys on more than one device, without ever putting a readable key, or anything that could open one, into the shared folder.
//   A device makes a random code of 120 bits. Each key is locked with it (AES-256-GCM) before it enters the shared file. The code is shown only on that device, typed once on the next one,
//   and kept on each device under that device's own lock. Whoever gets hold of the whole folder, and even the profile's password, cannot open the keys: there is nothing to guess.
//   key_box   shared:       locked keys, and one "check" entry that tells whether a typed code is right
//   key_here  never shared: this device's copy of the code, and which version of each key both sides last agreed on
import { createHash, randomBytes } from 'node:crypto';
import type { Router } from './ai/router.ts';
import type { Db, Row } from './db.ts';
import { now } from './db.ts';
import { decryptSecret, encryptSecret } from './secrets.ts';

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, which are easily misread
export const makeCode = () => { let bits = 0n; for (const b of randomBytes(15)) bits = (bits << 8n) | BigInt(b); let s = ''; for (let i = 0; i < 24; i++) { s = LETTERS[Number(bits & 31n)] + s; bits >>= 5n; } return s.replace(/.{4}(?!$)/g, '$&-'); };
export const readCode = (t: string) => { const s = t.toUpperCase().replace(/[\s\-–—_.]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1'); return s.length === 24 && [...s].every((c) => LETTERS.includes(c)) ? s : null; };
const lockOf = (profile: string, code: string) => createHash('sha256').update(`suprasuta-questionnaire keys v1|${profile}|${readCode(code)}`).digest();
const COLS = ['provider', 'label', 'last4', 'model', 'extra', 'allow_paid', 'enabled', 'priority', 'created_at'] as const, print = (o: unknown) => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 24);
type Item = Record<(typeof COLS)[number], any> & { key: string };

export class KeyShare {
  db: Db; router: Router; constructor(db: Db, router: Router) { this.db = db; this.router = router; }
  #here(p: string): { code: string; known: Record<string, string> } | null { const r = this.db.one('SELECT * FROM key_here WHERE profile_id=?', p); if (!r) return null; try { return { code: this.router.openHere(r.code, `code:${p}`), known: JSON.parse(r.known) }; } catch { return null; } }
  #keep(p: string, code: string, known: Record<string, string>) { this.db.run('INSERT INTO key_here VALUES(?,?,?) ON CONFLICT(profile_id) DO UPDATE SET code=excluded.code, known=excluded.known', p, this.router.lockHere(code, `code:${p}`), JSON.stringify(known)); }
  #check = (p: string) => this.db.one('SELECT * FROM key_box WHERE id=?', `${p}:check`);
  #fits(p: string, code: string) { const c = this.#check(p); if (!c) return false; try { return decryptSecret(c.blob, lockOf(p, code), `${p}:check`) === 'ok'; } catch { return false; } }
  state(p: string) { const on = !!this.#check(p), h = this.#here(p), open = on && !!h && this.#fits(p, h.code); return { on, open, there: on ? Number(this.db.one("SELECT count(*) n FROM key_box WHERE profile_id=? AND id NOT LIKE '%:check'", p)!.n) : 0 }; }
  /** Starts sharing with a new code. */
  start(p: string): string { const code = makeCode(); this.db.tx(() => { this.db.run('DELETE FROM key_box WHERE profile_id=?', p); this.#put(p, `${p}:check`, 'ok', code); this.#keep(p, code, {}); this.match(p); }); return code; }
  code(p: string) { const h = this.#here(p); return h && this.#fits(p, h.code) ? h.code : null; }
  /** Opens the box on this device with a code from another one. Returns how many keys arrived. */
  join(p: string, typed: string): number | null { const s = readCode(typed); if (!s || !this.#fits(p, s)) return null; const code = s.replace(/.{4}(?!$)/g, '$&-'), before = this.#mine(p).length; this.#keep(p, code, {}); this.match(p); return this.#mine(p).length - before; }
  /** Takes every locked key out of the shared file. Keys already on a device stay on that device. */
  stop(p: string) { this.db.tx(() => { this.db.run('DELETE FROM key_box WHERE profile_id=?', p); this.db.run('DELETE FROM key_here WHERE profile_id=?', p); }); }
  #mine(p: string) { return this.db.all('SELECT * FROM api_keys WHERE profile_id=?', p); }
  #put(p: string, id: string, plain: string, code: string) { this.db.run('INSERT INTO key_box VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET blob=excluded.blob, at=excluded.at', id, p, encryptSecret(plain, lockOf(p, code), id), now()); }
  #item(r: Row): Item | null { try { return { ...(Object.fromEntries(COLS.map((c) => [c, r[c]])) as any), key: this.router.keyOf(r) }; } catch { return null; } }
  #take(p: string, id: string, x: Item) { this.db.run('DELETE FROM api_keys WHERE id=?', id); this.db.insert('api_keys', { ...(Object.fromEntries(COLS.map((c) => [c, x[c] ?? null])) as any), id, profile_id: p, blob: this.router.lockHere(x.key, `${p}:${x.provider}:${id}`) }); }
  /** Brings the keys here and the locked ones into step: added, changed and removed on either side. A key changed on one side only keeps that change. */
  match(p: string): void {
    const h = this.#here(p); if (!h) return; if (!this.#check(p)) { this.db.run('DELETE FROM key_here WHERE profile_id=?', p); return; } if (!this.#fits(p, h.code)) return; // another code is in use: nothing is touched until it is typed here
    this.db.tx(() => {
      const lock = lockOf(p, h.code), box = new Map<string, Item>(), here = new Map<string, Item>(), known: Record<string, string> = {};
      for (const r of this.db.all("SELECT * FROM key_box WHERE profile_id=? AND id<>?", p, `${p}:check`)) { try { box.set(r.id, JSON.parse(decryptSecret(r.blob, lock, r.id))); } catch { /* damaged or foreign: left alone */ } }
      const unreadable = new Set<string>(); for (const r of this.#mine(p)) { const x = this.#item(r); if (x) here.set(r.id, x); else unreadable.add(r.id); }
      // The same key typed on both devices is one key.
      for (const [id, x] of here) if (!box.has(id) && !h.known[id]) for (const [other, y] of box) if (!here.has(other) && y.provider === x.provider && y.key === x.key) { this.db.run('DELETE FROM api_keys WHERE id=?', id); here.delete(id); break; }
      for (const id of new Set([...box.keys(), ...here.keys()])) {
        const a = here.get(id), b = box.get(id), was = h.known[id]; if (unreadable.has(id)) { if (b) { this.#take(p, id, b); known[id] = print(b); } continue; }
        if (a && b) { const pa = print(a), pb = print(b); if (pa !== pb) { if (pb === was) this.#put(p, id, JSON.stringify(a), h.code); else this.#take(p, id, b); } known[id] = pb === was ? pa : pb; }
        else if (a) { if (was) this.db.run('DELETE FROM api_keys WHERE id=?', id); else { this.#put(p, id, JSON.stringify(a), h.code); known[id] = print(a); } }
        else if (b) { if (was) this.db.run('DELETE FROM key_box WHERE id=?', id); else { this.#take(p, id, b); known[id] = print(b); } }
      }
      if (JSON.stringify(known) !== JSON.stringify(h.known)) this.#keep(p, h.code, known);
    });
  }
  matchAll() { for (const r of this.db.all('SELECT profile_id p FROM key_here')) this.match(r.p); }
}
