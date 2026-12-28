// Suprasuta Questionnaire for Windows: one window, one icon near the clock, and the same local server the browser version uses.
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, protocol, screen, session, shell, Tray, utilityProcess } from 'electron';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';

const here = import.meta.dirname, NAME = 'Suprasuta Questionnaire', win32 = process.platform === 'win32', store = !!process.windowsStore;
const { release, appId } = JSON.parse(readFileSync(path.join(here, 'package.json'), 'utf8'));
const secret = randomBytes(32).toString('base64url'), quiet = process.argv.includes('--quiet');
if (!app.requestSingleInstanceLock() || process.argv.includes('--quit')) app.exit(0); // "--quit" is how the installer asks a running copy to save and close
const SHELL = 'suprasuta://shell/', PAGES = { 'welcome.html': 'text/html', 'starting.html': 'text/html', 'welcome.js': 'text/javascript', 'page.css': 'text/css' }; // the shell's own small pages
protocol.registerSchemesAsPrivileged([{ scheme: 'suprasuta', privileges: { standard: true, secure: true } }]);
if (win32 && !store) app.setAppUserModelId(appId);

// ---------- small settings of the shell itself. Learning is never kept here.
const file = path.join(app.getPath('userData'), 'settings.json'), logFile = path.join(app.getPath('userData'), 'app.log');
let set = { home: '', background: true, startup: true, theme: 'system', port: 4780, bounds: null, told: false };
try { set = { ...set, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* first start */ }
const keep = (x) => { Object.assign(set, x); mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file + '.new', JSON.stringify(set, null, 1)); renameSync(file + '.new', file); };
const log = (t) => { try { if (existsSync(logFile) && statSync(logFile).size > 1e6) renameSync(logFile, logFile + '.old'); appendFileSync(logFile, `${new Date().toISOString()} ${String(t).trimEnd()}\n`); } catch { /* a full disk must not stop the app */ } };

let win = null, tray = null, engine = null, port = set.port, quitting = false, last = '', ready = null;
const origin = () => `http://localhost:${port}`, ours = (u) => { try { return new URL(u).origin === origin(); } catch { return false; } }, local = (u) => u.startsWith(SHELL);

// ---------- where everything is kept
const usual = () => path.join(app.getPath('home'), NAME), hasLearning = (d) => existsSync(path.join(d, 'data', 'questionnaire.db'));
const synced = (d) => /[\\/](onedrive|dropbox|google drive|my drive|iclouddrive)([ -][^\\/]*)?([\\/]|$)/i.test(d + path.sep) || [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial].some((o) => o && (d + path.sep).toLowerCase().startsWith(o.toLowerCase() + path.sep));
const about = (d) => ({ path: d, learning: hasLearning(d), synced: synced(d) });

// ---------- the server
const asks = (p) => fetch(`http://localhost:${p}/api/session`, { signal: AbortSignal.timeout(1500) }).then((r) => (r.headers.get('x-frame-options') === 'DENY' && r.headers.get('permissions-policy')?.startsWith('microphone=(self)') ? (r.headers.get('x-suprasuta-app') ? 'app' : 'copy') : 'other')).catch(() => null);
// A browser tab left open from before keeps calling this address. Such a call is dropped, or the check would wait for it for ever.
const free = (p) => new Promise((ok) => { const s = createServer((c) => c.destroy()); s.once('error', () => ok(false)); s.listen(p, '127.0.0.1', () => s.close(() => ok(true))); });
async function findPort() {
  port = set.port;
  if (await free(port)) return true;
  const who = await asks(port);
  if (who === 'app') { if (!quiet || win) dialog.showErrorBox(NAME, 'Another copy of this app is already open, perhaps in another Windows account or under another name. Please close it first.'); return false; }
  if (who === 'copy') { // the browser version, in its black window, perhaps on the same learning: never both at once
    if (quiet && !win) return false;
    const { response } = await dialog.showMessageBox(win ?? undefined, { type: 'question', title: NAME, message: 'The browser version is open too', detail: 'Only one of them can be open at a time. Your work is saved as you go, so closing the other one loses nothing.', buttons: ['Close that one and continue', 'Cancel'], defaultId: 0, cancelId: 1, noLink: true });
    if (response) return false;
    await new Promise((ok) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)"; if ($p.Name -eq 'node.exe' -and $p.CommandLine -match 'server.main\\.ts') { Stop-Process -Id $p.ProcessId -Force } }`], { windowsHide: true }, () => ok()));
    for (let i = 0; i < 40; i++) { if (await free(port)) return true; await new Promise((r) => setTimeout(r, 250)); }
    dialog.showErrorBox(NAME, 'The browser version could not be closed. Please close its black window, then open this app again.'); return false;
  }
  for (let p = port + 1; p < port + 20; p++) if (await free(p)) { port = p; return true; } // another program uses the usual address
  return false;
}
async function start() {
  if (!(await findPort())) { quitting = true; app.quit(); return false; }
  last = '';
  const e = (engine = utilityProcess.fork(path.join(here, 'server', 'main.mjs'), [], { stdio: 'pipe', serviceName: NAME, env: { ...process.env, SQ_PORT: String(port), NODE_ENV: 'production' } }));
  for (const s of [e.stdout, e.stderr]) s?.on('data', (b) => { const t = String(b); if (/ExperimentalWarning|--trace-warnings/.test(t)) return; last = (last + t).slice(-4000); log(t); });
  return new Promise((ok) => {
    let up = false;
    e.on('message', async (m) => {
      if (m.type === 'hello') e.postMessage({ type: 'begin', home: set.home, secret });
      if (m.type === 'ready') { up = true; log(`Version ${release} ready on ${port}`); ok(true); }
      if (m.type === 'notice') notice(m.data.title, m.data.body);
      if (m.type === 'signin' && win) { show(); void win.loadURL(origin() + m.data); } // the window holds the matching cookie, so only it can finish the sign-in
      if (m.type === 'folder') { const r = await dialog.showOpenDialog(win, { title: 'Choose where your books are kept', properties: ['openDirectory', 'createDirectory'] }); e.postMessage({ type: 'answer', id: m.id, value: r.canceled ? null : r.filePaths[0] }); }
    });
    e.on('exit', async (code) => { if (engine === e) engine = null; if (e.meant || quitting) return ok(false); log(`The server stopped (${code})`); if (!up) ok(false); await trouble(); });
  });
}
async function trouble() {
  const why = [...last.matchAll(/Error: (.+)/g)].at(-1)?.[1] ?? 'It stopped without saying why.';
  const { response } = await dialog.showMessageBox(win ?? undefined, { type: 'warning', title: NAME, message: 'Suprasuta Questionnaire could not carry on', detail: `${why}\n\nYour saved work is safe in:\n${set.home}`, buttons: ['Try again', 'Use a different folder', 'Close'], defaultId: 0, cancelId: 2, noLink: true });
  if (response === 0) return begin(); if (response === 1) return welcome(); quitting = true; app.quit();
}
function stop() { const e = engine; if (!e) return Promise.resolve(); e.meant = true; return new Promise((ok) => { const t = setTimeout(() => { e.kill(); ok(); }, 5000); e.once('exit', () => { clearTimeout(t); ok(); }); e.postMessage({ type: 'stop' }); }); }

// ---------- the window
const dark = () => nativeTheme.shouldUseDarkColors;
function makeWindow() {
  const seen = (b) => screen.getAllDisplays().some(({ workArea: w }) => b.x + b.width > w.x + 80 && b.x < w.x + w.width - 80 && b.y + 30 > w.y && b.y < w.y + w.height - 80); // a screen may have been unplugged since
  const b = set.bounds && (set.aside || seen(set.bounds)) ? set.bounds : { width: 1280, height: 860 };
  win = new BrowserWindow({ ...b, minWidth: 360, minHeight: 560, show: false, title: `${NAME} ${release}`, backgroundColor: dark() ? '#0b0d14' : '#d9cfc6', autoHideMenuBar: true, icon: path.join(here, win32 ? 'icon.ico' : 'icon.png'),
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false, devTools: !app.isPackaged } });
  if (set.max) win.maximize();
  const out = (u) => { if (/^https:\/\//i.test(u)) void shell.openExternal(u); };
  win.webContents.setWindowOpenHandler(({ url }) => { out(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (ours(u) || local(u)) return; e.preventDefault(); out(u); }); // sign-in pages open in the real browser, as Google and Microsoft require
  win.webContents.on('will-redirect', (e, u) => { if (!ours(u)) e.preventDefault(); });
  win.webContents.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.on('context-menu', (_e, p) => { const m = []; if (p.isEditable) m.push({ role: 'undo' }, { type: 'separator' }, { role: 'cut' }); if (p.isEditable || p.selectionText) m.push({ role: 'copy' }); if (p.isEditable) m.push({ role: 'paste' }); m.push({ role: 'selectAll' }); Menu.buildFromTemplate(m).popup({ window: win }); });
  win.webContents.on('render-process-gone', (_e, d) => { log(`The page stopped: ${d.reason}`); if (!quitting && ready) void win?.loadURL(origin()); });
  const where = () => { if (win && !win.isMinimized()) keep({ bounds: win.getNormalBounds(), max: win.isMaximized() }); };
  win.on('close', (e) => {
    where(); if (quitting || !engine || !set.background) return;
    e.preventDefault(); win.hide(); if (!set.told) { keep({ told: true }); notice('Still running, so your reminders arrive', 'To stop it, right-click its icon near the clock and choose Quit.'); }
  });
  win.on('closed', () => { win = null; if (!quitting && !(set.background && engine)) { quitting = true; app.quit(); } });
}
function show() { if (!win) { void open(); return; } if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
async function open() { if (!win) makeWindow(); win.show(); if (!ready) await win.loadURL(SHELL + 'starting.html'); if (await ready) await win?.loadURL(origin()).catch(() => {}); }
async function begin() { await stop(); ready = start(); if (quiet && !win) { await ready; } else { await open(); } }
async function welcome() { await stop(); ready = null; if (!win) makeWindow(); await win.loadURL(SHELL + 'welcome.html'); win.show(); }
function notice(title, body) { if (!Notification.isSupported()) return; const n = new Notification({ title, body, icon: path.join(here, 'icon.png') }); n.on('click', () => { show(); if (win && ours(win.webContents.getURL())) void win.webContents.executeJavaScript("location.hash='todo'"); }); n.show(); }
const startup = (on) => { if (win32 && app.isPackaged && !store) app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: ['--quiet'] }); };

// ---------- what the pages may ask for. Each page is checked, so nothing else can ask.
const state = () => ({ home: set.home, startup: set.startup, background: set.background, store });
const from = (test, f) => (e, ...a) => { if (e.senderFrame !== win?.webContents.mainFrame || !test(e.senderFrame.url)) throw new Error('Refused'); return f(...a); };
ipcMain.handle('desktop:get', from(ours, state));
ipcMain.handle('desktop:set', from(ours, (x) => { for (const k of ['startup', 'background']) if (typeof x?.[k] === 'boolean') keep({ [k]: x[k] }); startup(set.startup); return state(); }));
ipcMain.handle('desktop:show', from(ours, async () => { await shell.openPath(set.home); }));
ipcMain.handle('desktop:move', from(ours, async () => { await welcome(); }));
ipcMain.handle('desktop:agreed', from(ours, () => set.agreed ?? null));
ipcMain.handle('desktop:agree', from(ours, (a) => { if (typeof a?.terms === 'string' && typeof a?.at === 'string') keep({ agreed: { terms: a.terms.slice(0, 40), at: a.at.slice(0, 40) } }); }));
ipcMain.handle('desktop:look', from(ours, (t) => { const v = ['light', 'dark'].includes(t) ? t : 'system'; nativeTheme.themeSource = v; keep({ theme: v }); }));
ipcMain.handle('welcome:get', from(local, () => ({ usual: about(usual()), now: set.home ? about(set.home) : null, startup: set.startup, background: set.background, store })));
ipcMain.handle('welcome:pick', from(local, async (have) => {
  const r = await dialog.showOpenDialog(win, { title: have ? 'Choose the folder that holds your learning' : 'Choose where to keep your learning', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return null;
  let d = r.filePaths[0]; if (!have && !hasLearning(d) && path.basename(d) !== NAME) d = path.join(d, NAME);
  if (have) for (const up of [d, path.dirname(d)]) if (hasLearning(up)) return about(up); return about(d);
}));
ipcMain.handle('welcome:begin', from(local, async (x) => {
  const d = path.resolve(String(x.home)), low = d.toLowerCase() + path.sep; if (!path.isAbsolute(String(x.home)) || d.startsWith('\\\\')) return 'Please choose a folder on this computer.';
  if ([process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, app.getAppPath(), app.getPath('userData')].some((b) => b && low.startsWith(b.toLowerCase() + path.sep))) return 'Windows keeps that folder for programs. Please choose another.';
  try { mkdirSync(path.join(d, 'data'), { recursive: true }); const t = path.join(d, 'data', '.can-write'); writeFileSync(t, ''); (await import('node:fs')).rmSync(t); } catch { return 'This app may not write in that folder. Please choose another.'; }
  keep({ home: d, startup: !!x.startup, background: !!x.background }); startup(set.startup); setImmediate(() => void begin()); return null;
}));

app.on('second-instance', (_e, argv) => { if (argv.includes('--quit')) { quitting = true; app.quit(); } else if (argv.includes('--quiet')) return; else if (set.home) show(); else win?.focus(); });
app.on('window-all-closed', () => { /* the tray icon decides */ });
app.on('web-contents-created', (_e, wc) => wc.on('will-attach-webview', (e) => e.preventDefault()));
process.on('unhandledRejection', (e) => log(`Unexpected: ${e?.stack ?? e}`));
let stopped = false;
app.on('before-quit', (e) => { quitting = true; if (stopped || !engine) return; e.preventDefault(); void session.defaultSession.cookies.flushStore().catch(() => {}).then(stop).then(() => { stopped = true; app.quit(); }); });
app.whenReady().then(async () => {
  nativeTheme.themeSource = set.theme;
  protocol.handle('suprasuta', (q) => { const f = new URL(q.url).pathname.slice(1); return Object.hasOwn(PAGES, f) ? new Response(readFileSync(path.join(here, f)), { headers: { 'content-type': PAGES[f] + '; charset=utf-8' } }) : new Response('', { status: 404 }); });
  const EASY = ['clipboard-sanitized-write', 'fullscreen', 'screen-wake-lock'], s = session.defaultSession, mayListen = (wc, perm, d) => perm === 'media' && ours(wc?.getURL() ?? '') && !(d?.mediaTypes ?? [d?.mediaType]).includes('video');
  s.webRequest.onBeforeSendHeaders((d, cb) => cb({ requestHeaders: ours(d.url) ? { ...d.requestHeaders, 'x-suprasuta-window': secret } : d.requestHeaders }));
  s.setPermissionRequestHandler((wc, perm, cb, d) => cb(mayListen(wc, perm, d) || (EASY.includes(perm) && ours(wc.getURL()))));
  s.setPermissionCheckHandler((wc, perm, _o, d) => mayListen(wc, perm, d) || (EASY.includes(perm) && ours(wc?.getURL() ?? '')));
  const quit = () => { quitting = true; app.quit(); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '&File', submenu: [{ label: 'Print…', accelerator: 'Ctrl+P', click: () => win?.webContents.print() }, { label: 'Open my learning folder', click: () => set.home && void shell.openPath(set.home) }, { type: 'separator' }, { label: 'Quit', accelerator: 'Ctrl+Q', click: quit }] },
    { label: '&Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: '&View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])] },
    { label: '&Help', submenu: [{ label: `About ${NAME}`, click: () => void dialog.showMessageBox(win ?? undefined, { type: 'info', title: NAME, message: `${NAME}\nVersion ${release}`, detail: 'Turns books and documents into evidence of understanding and retention.\n\nEverything stays on this computer unless you choose a cloud AI for a document.\n\n© 2026 Narashiman Krishnamurthy', noLink: true }) }, { label: 'Licences of the parts used', click: () => void shell.openPath(path.join(process.resourcesPath, 'THIRD-PARTY-NOTICES.txt')) }] },
  ]));
  tray = new Tray(path.join(here, win32 ? 'icon.ico' : 'icon.png')); tray.setToolTip(NAME); tray.on('click', show);
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open', click: show }, { type: 'separator' }, { label: 'Quit', click: quit }]));
  if (set.home && !existsSync(set.home)) { if (quiet) return quit(); await welcome(); } else if (set.home) await begin(); else await welcome();
});
