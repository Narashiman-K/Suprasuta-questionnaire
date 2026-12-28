import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, statSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from './ai/router.ts';
import { buildApp } from './app.ts';
import { DatabaseSync } from 'node:sqlite';
import { desktop } from './desktop.ts';
import { Db, SCHEMA } from './db.ts';
import { ProfileFolder } from './files.ts';
import { Jobs } from './jobs.ts';
import { Library } from './library.ts';
import { SignIn } from './oauth.ts';
import { loadMasterKey, sha } from './secrets.ts';
import { bringKeys, cleanShared } from './keys-local.ts';
import { KeyShare } from './key-share.ts';
import { Narrator } from './narrator.ts';
import { SHARED, Sync } from './sync.ts';
import { diskMemory, FolderStore } from './sync-folder.ts';
import { Study } from './study.ts';
import { Reminders, windowsNotice } from './tasks.ts';
import { LocalWhisper } from './voice.ts';

const root = path.resolve(import.meta.dirname, '..');
const desk = await desktop(), home = desk?.home ?? root; // the Windows app keeps the same three folders, wherever the learner chose
const port = Number(process.env.SQ_PORT ?? 4780), dataDir = path.resolve(process.env.SQ_DATA ?? path.join(home, 'data'));
const url = `http://localhost:${port}`;
const show = () => { if (!process.env.SQ_NO_OPEN && process.platform === 'win32') execFile('explorer.exe', [url], () => {}); };

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')), version: string = pkg.release ?? pkg.version;
// If this app is already open, use it; if the open copy is an older version, it is closed and replaced. Every step is saved as it happens, so nothing is lost.
const ask = () => fetch(`${url}/api/session`, { signal: AbortSignal.timeout(1500) }).then(async (r) => (r.headers.get('x-suprasuta-app') ? { version: 'app' } : r.ok && r.headers.get('x-frame-options') === 'DENY' ? { version: ((await r.json()) as any).version ?? 'older' } : null)).catch(() => null);
const open = desk ? null : await ask(); // the Windows app looks for another copy before it starts this server
if (open?.version === 'app') { console.log('Suprasuta Questionnaire is already open as a Windows app. Use that window, or quit it first (right-click its icon near the clock).'); process.exit(0); }
if (open?.version === version) { console.log(`Suprasuta Questionnaire ${version} is already running at ${url}`); show(); process.exit(0); }
if (open) {
  console.log(`An older version (${open.version}) is still running. Replacing it with ${version}…`);
  if (process.platform === 'win32') execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)"; if ($p.Name -eq 'node.exe' -and $p.CommandLine -match 'server.main\\.ts') { Stop-Process -Id $p.ProcessId -Force } }`], { windowsHide: true });
  for (let i = 0; i < 20 && (await ask()); i++) await new Promise((r) => setTimeout(r, 250));
  if (await ask()) { console.log('The older version could not be closed. Please close its black window and start again.'); process.exit(1); }
}

mkdirSync(path.join(dataDir, 'files'), { recursive: true });
// This computer works on its own copy, kept outside the learning folder, and exchanges changes with the copy in the folder (see sync.ts).
// So the folder may be in OneDrive or Google Drive, and may be open on a phone and on another computer at the same time.
const work = path.resolve(process.env.SQ_WORK ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), '.local', 'share'), 'Suprasuta Questionnaire', 'work', sha(path.resolve(dataDir).toLowerCase()).slice(0, 16)));
mkdirSync(work, { recursive: true });
// Two copies of the app on the same working copy could overwrite each other. The first one holds this empty file for as long as it runs; Windows lets go of it even after a crash.
const taken = () => { const why = 'This learning folder is already open in another copy of Suprasuta Questionnaire. Please close that one first.'; if (desk) throw new Error(why); console.log(why); process.exit(1); };
const only = new DatabaseSync(path.join(work, 'one-at-a-time.lock')); try { only.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE'); } catch { taken(); } (globalThis as any).holding = only; // without a name that lasts, Node's memory clean-up would let go of it
const before = path.join(dataDir, 'one-at-a-time.lock'); if (existsSync(before)) { const l = new DatabaseSync(before); try { l.exec('BEGIN EXCLUSIVE; ROLLBACK'); } catch { taken(); } finally { l.close(); } rmSync(before, { force: true }); } // versions up to 1.8 worked in the folder itself
const dbFile = path.join(work, 'questionnaire.db'), shared = path.join(dataDir, ...SHARED.split('/').slice(1));
if (!existsSync(dbFile) && existsSync(shared)) adopt();
beforeUpdate();
const db = new Db(dbFile);
const store = path.basename(dataDir) === 'data' ? new FolderStore(path.dirname(dataDir)) : new FolderStore(dataDir, 'data/');
const router = new Router(db, loadMasterKey(work, dataDir));
const study = new Study(db, router), lib = new Library(db, path.resolve(process.env.SQ_LIBRARY ?? (process.env.SQ_DATA ? path.join(dataDir, 'QnA-Built-by-apps') : path.join(home, 'QnA-Built-by-apps'))), path.join(dataDir, 'files')), jobs = new Jobs(study, lib);
await lib.migrate();
moveOut('speech'); moveOut('voice-cache'); // up to version 2.1 these large files were in the learning folder, and so in the cloud
const voice = new LocalWhisper(path.join(work, 'speech')), narrator = new Narrator(path.join(work, 'speech'));
const keys = new KeyShare(db, router), brought = bringKeys(db, router, work); if (brought) console.log(`${brought} AI keys of this computer were brought along.`);
const reminders = new Reminders(db, () => study.clock(), process.env.SQ_NO_NOTICE ? undefined : desk ? (title, body) => desk.tell('notice', { title, body }) : windowsNotice(url));
const folder = new ProfileFolder(db, lib, () => study.clock());
const sync = new Sync(db, store, diskMemory(path.join(work, 'sync')), (f) => new Db(f).close(), (n) => { if (n) for (const d of db.all('SELECT id FROM documents')) lib.touch(d.id); keys.matchAll(); });
keys.matchAll(); await sync.now(); cleanShared(dataDir, work); if (sync.state.problem) console.error('Learning folder:', sync.state.problem); backup();
const app = await buildApp({ desktop: desk ?? undefined, reminders, folder, sync, keys, narrator, localDir: work, voice, db, router, study, jobs, lib, signIn: new SignIn(path.join(home, 'config', 'signin.local.json')), dataDir, webDir: path.join(root, 'web', 'dist'), port });
await app.listen({ port, host: '127.0.0.1' });
jobs.start(); lib.start(); reminders.start(); folder.start(); sync.start(Number(process.env.SQ_SYNC_MS ?? 15_000));
if (desk) desk.tell('ready', { port, version }); else { console.log(`\n  Suprasuta Questionnaire ${version} is running at ${url}\n  Keep this window open while you study. Close it to stop.\n`); show(); }
const stop = async () => { reminders.stop(); folder.stop(); await app.close(); await jobs.stop(); lib.stop(); voice.stop(); narrator.stop(); await sync.stop(); db.close(); only.close(); process.exit(0); };
desk?.onStop(stop); process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('SIGHUP', stop); // SIGHUP: the window was closed

function moveOut(name: string) {
  const from = path.join(dataDir, name), to = path.join(work, name); if (!existsSync(from) || path.resolve(from) === path.resolve(to)) return;
  try { cpSync(from, to, { recursive: true, force: false }); const same = (a: string, b: string): boolean => readdirSync(a, { withFileTypes: true }).every((f) => { const x = path.join(a, f.name), y = path.join(b, f.name); return existsSync(y) && (f.isDirectory() ? same(x, y) : statSync(x).size === statSync(y).size); }); if (same(from, to)) rmSync(from, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { console.error(`Moving ${name}:`, (e as Error).message); }
}
// The first time this computer opens a folder: it takes a copy of what is there. Everything, because the folder may come from version 1.8 or earlier, where AI keys were kept in the same file.
function adopt() {
  const old = new DatabaseSync(shared), kept = path.join(dataDir, 'backups', `before-sharing-${new Date().toISOString().slice(0, 10)}.db`);
  try {
    old.exec('PRAGMA busy_timeout=3000'); if ((old.prepare('PRAGMA user_version').get() as any).user_version > SCHEMA) throw new Error('Your learning was last opened with a newer version of this app. Please update this one. Nothing was changed.');
    mkdirSync(path.dirname(kept), { recursive: true }); rmSync(dbFile + '.new', { force: true }); old.exec(`VACUUM INTO '${(dbFile + '.new').replaceAll("'", "''")}'`); // reads everything, also what a crash left beside the file
    try { old.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE'); } catch { /* something else is reading it; the copy is complete all the same */ }
  } finally { old.close(); }
  if (!existsSync(kept)) copyFileSync(dbFile + '.new', kept); renameSync(dbFile + '.new', dbFile);
}
// An app update may change the database, so a full copy is kept first. These copies are never deleted automatically.
function beforeUpdate() {
  if (!existsSync(dbFile)) return;
  const old = new DatabaseSync(dbFile), v = old.prepare('PRAGMA user_version').get()!.user_version as number;
  if (v < SCHEMA) old.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  old.close();
  if (v < SCHEMA) { mkdirSync(path.join(dataDir, 'backups'), { recursive: true }); copyFileSync(dbFile, path.join(dataDir, 'backups', `before-update-from-v${v}.db`)); }
}
// One copy of the learning per day, keeping the last seven. The original documents are not copied.
function backup() {
  const dir = path.join(dataDir, 'backups'), to = path.join(dir, `questionnaire-${new Date().toISOString().slice(0, 10)}.db`);
  mkdirSync(dir, { recursive: true });
  if (existsSync(to)) return;
  writeFileSync(to, sync.snapshot());
  for (const f of readdirSync(dir).filter((f) => f.startsWith('questionnaire-')).sort().slice(0, -7)) rmSync(path.join(dir, f));
}
