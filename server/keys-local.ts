// AI keys belong to this computer, not to one learning folder.
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import type { Router } from './ai/router.ts';
import type { Db, Row } from './db.ts';
import { decryptSecret, loadMasterKey } from './secrets.ts';
import { OWN } from './sync.ts';

/** When a person starts using another folder on this computer, the keys they already gave here come along. Once for each folder; they are unlocked and locked again in memory. */
export function bringKeys(db: Db, router: Router, work: string): number {
  const done = path.join(work, 'keys-brought'), all = path.dirname(work); if (existsSync(done)) return 0; let n = 0, trouble = false;
  for (const d of readdirSync(all, { withFileTypes: true })) {
    const from = path.join(all, d.name), f = path.join(from, 'questionnaire.db'); if (!d.isDirectory() || from === work || !existsSync(f) || !['master.dpapi', 'master.key'].some((x) => existsSync(path.join(from, x)))) continue;
    try {
      const o = new DatabaseSync(f, { readOnly: true }); let rows: Row[] = []; try { rows = o.prepare('SELECT * FROM api_keys ORDER BY priority').all() as Row[]; } finally { o.close(); } if (!rows.length) continue; const master = loadMasterKey(from);
      for (const r of rows) { if (!db.one('SELECT 1 x FROM profiles WHERE id=?', r.profile_id) || db.one('SELECT 1 x FROM api_keys WHERE id=?', r.id)) continue; const key = decryptSecret(r.blob, master, `${r.profile_id}:${r.provider}:${r.id}`); if (db.all('SELECT * FROM api_keys WHERE profile_id=? AND provider=?', r.profile_id, r.provider).some((x) => { try { return router.keyOf(x) === key; } catch { return false; } })) continue; db.insert('api_keys', { ...r, blob: router.lockHere(key, `${r.profile_id}:${r.provider}:${r.id}`) } as any); n++; }
    } catch (e) { trouble = true; console.error('Keys from another folder:', (e as Error).message); }
  }
  if (!trouble) writeFileSync(done, ''); return n;
}
/** Backups made by version 1.8 and earlier hold locked AI keys. They have no place in a folder that may be in the cloud, so they are taken out, and so is the lock that belonged to them. Only on the computer they belong to. */
export function cleanShared(dataDir: string, work: string): number {
  const lock = ['master.dpapi', 'master.key'].map((x) => path.join(dataDir, x)).find((x) => existsSync(x)), dir = path.join(dataDir, 'backups'); if (path.resolve(dataDir) === path.resolve(work)) return 0;
  if (lock) try { loadMasterKey(dataDir); } catch { return 0; } // made on another computer: left for that one to do
  let n = 0, ok = true; for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.db')) : []) try {
    const o = new DatabaseSync(path.join(dir, f)); try { const has = OWN.filter((t) => o.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name=?").get(t) && o.prepare(`SELECT 1 x FROM ${t} LIMIT 1`).get()); if (has.length) { o.exec('PRAGMA secure_delete=ON; PRAGMA journal_mode=DELETE'); for (const t of has) o.exec(`DELETE FROM ${t}`); o.exec('VACUUM'); n++; } } finally { o.close(); }
  } catch (e) { ok = false; console.error(`Backup ${f}:`, (e as Error).message); }
  if (ok && lock) rmSync(lock, { force: true }); return n;
}
