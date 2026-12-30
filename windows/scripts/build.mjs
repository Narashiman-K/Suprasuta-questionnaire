// Builds the Windows app.   node scripts/build.mjs --installer | --store | --stage   [--arch=x64|arm64]   (run `npm install` here once first)
//   --installer  a normal Windows installer for this kind of computer, in windows/release
//   --store      the two packages the Microsoft Store wants (ARM and Intel); the Store signs them
//   --stage      only the app folder, to try with `npm run try`
import { build } from 'esbuild';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = path.resolve(import.meta.dirname, '..'), root = path.resolve(here, '..'), stage = path.join(here, 'stage', 'app'), has = (a) => process.argv.includes('--' + a);
const trial = has('trial'), NAME = 'Suprasuta Questionnaire' + (trial ? ' Trial' : ''), ID = 'com.suprasuta.questionnaire' + (trial ? '.trial' : ''); // --trial: a separate app for testing the installer without touching the real one
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')), [, main, minor] = pkg.version.split('.');
const arch = process.argv.find((a) => a.startsWith('--arch='))?.slice(7) ?? process.arch, plat = process.platform;
if (!/^\d{8}\.\d+\.\d+$/.test(pkg.version)) throw new Error('The project version must look like 20261229.1.7');

// ---------- icons, all from the one picture
const png = readFileSync(path.join(here, 'assets', 'icon.png'));
if (!existsSync(path.join(here, 'assets', 'icon.ico'))) throw new Error('assets/icon.ico is missing');

async function stageApp(cpu) {
  rmSync(path.join(here, 'stage'), { recursive: true, force: true }); mkdirSync(path.join(stage, 'server'), { recursive: true });
  const web = path.join(stage, 'web', 'dist'); execFileSync(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', web, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
  const stub = path.join(here, 'stage', 'empty.mjs'); writeFileSync(stub, "export default function sharp() { throw new Error('Pictures are not used here.'); }");
  const r = await build({ entryPoints: { main: path.join(root, 'server', 'main.ts'), 'voice-worker': path.join(root, 'server', 'voice-worker.ts'), 'narrator-worker': path.join(root, 'server', 'narrator-worker.ts') }, outdir: path.join(stage, 'server'), outExtension: { '.js': '.mjs' }, bundle: true, platform: 'node', format: 'esm', target: 'node24', metafile: true, logLevel: 'warning',
    external: ['pdfjs-dist/*', 'onnxruntime-node', 'onnxruntime-common', '@napi-rs/canvas'], alias: { sharp: stub }, // sharp is for pictures, and this app only gives Whisper sound
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" }, legalComments: 'none' });
  const nm = path.join(root, 'node_modules'), to = path.join(stage, 'node_modules'), copy = (p) => cpSync(path.join(nm, p), path.join(to, p), { recursive: true });
  for (const p of ['pdfjs-dist/package.json', 'pdfjs-dist/LICENSE', 'pdfjs-dist/legacy/build/pdf.mjs', 'pdfjs-dist/legacy/build/pdf.worker.mjs', 'pdfjs-dist/cmaps', 'pdfjs-dist/standard_fonts', 'pdfjs-dist/wasm', 'pdfjs-dist/iccs', 'onnxruntime-node/package.json', 'onnxruntime-node/dist', 'onnxruntime-common/package.json', 'onnxruntime-common/dist/cjs', 'onnxruntime-common/dist/esm']) copy(p);
  cpSync(path.join(nm, 'kokoro-js', 'voices'), path.join(stage, 'voices'), { recursive: true, filter: (f) => !/[\\/][^ab][a-z]_\w+\.bin$/.test(f) }); // the narrator's 28 English voices
  cpSync(path.join(root, 'server', 'words'), path.join(stage, 'server', 'words'), { recursive: true }); // and its dictionary
  const bin = `onnxruntime-node/bin/napi-v6/${plat}/${cpu}`; for (const f of readdirSync(path.join(nm, bin))) if (!/^(DirectML|dxcompiler|dxil)\.dll$/i.test(f)) copy(`${bin}/${f}`); // the graphics-card parts are not used
  for (const d of ['onnxruntime-node/dist', 'onnxruntime-common/dist']) for (const f of readdirSync(path.join(to, d), { recursive: true })) if (/\.(map|d\.ts)$/.test(f)) rmSync(path.join(to, d, f));
  const parts = {}; for (const n of ['pdfjs-dist', 'onnxruntime-node', 'onnxruntime-common']) { const f = path.join(to, n, 'package.json'), j = JSON.parse(readFileSync(f, 'utf8')); parts[n] = j.version; writeFileSync(f, JSON.stringify({ name: j.name, version: j.version, license: j.license, main: j.main, type: j.type, exports: j.exports })); } // their optional helpers are not used here
  for (const f of readdirSync(path.join(here, 'src'))) cpSync(path.join(here, 'src', f), path.join(stage, f));
  for (const f of ['icon.png', 'icon.ico']) cpSync(path.join(here, 'assets', f), path.join(stage, f));
  // Windows only accepts small version numbers, so 20261229.1.7 is 1.7.0 to Windows. The full number is shown inside the app.
  writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ name: 'suprasuta-questionnaire' + (trial ? '-trial' : ''), productName: NAME, appId: ID, version: `${main}.${minor}.0`, release: pkg.version, description: 'Turns books and documents into evidence of understanding and retention.', author: 'Narashiman Krishnamurthy', main: 'main.mjs', type: 'module', dependencies: parts }, null, 1));
  // The licences of everything inside
  const names = new Set(['react', 'react-dom', 'scheduler', 'pdfjs-dist', 'onnxruntime-node', 'onnxruntime-common']); for (const f of Object.keys(r.metafile.inputs)) { const m = f.replaceAll('\\', '/').match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)\//); if (m) names.add(m[1]); }
  const text = [...names].sort().map((n) => { const d = path.join(nm, n); if (!existsSync(d)) return ''; const j = JSON.parse(readFileSync(path.join(d, 'package.json'), 'utf8')), l = readdirSync(d).find((f) => /^licen[cs]e/i.test(f)); return `${n} ${j.version} (${typeof j.license === 'string' ? j.license : j.license?.type ?? 'see its site'})\n${l && statSync(path.join(d, l)).isFile() ? readFileSync(path.join(d, l), 'utf8').trim() : ''}\n`; }).filter(Boolean);
  // No part may force the whole app to be open source. Parts that offer a second licence are used under that one.
  const strict = [...names].filter((n) => { const f = path.join(nm, n, 'package.json'); return existsSync(f) && /GPL|SSPL|CC-BY-NC/i.test(String(JSON.parse(readFileSync(f, 'utf8')).license ?? '')) && !/\bOR\b/i.test(String(JSON.parse(readFileSync(f, 'utf8')).license)); });
  const hidden = readdirSync(path.join(stage, 'server')).filter((f) => f.endsWith('.mjs') && /(?<!W)eSpeak|(?<![A-Za-z])espeak/.test(readFileSync(path.join(stage, 'server', f), 'utf8'))); if (strict.length || hidden.length) throw new Error('These parts may not be sold inside a closed app: ' + [...strict, ...hidden].join(', '));
  text.push(readFileSync(path.join(root, 'server', 'words', 'NOTICE.txt'), 'utf8'));
  writeFileSync(path.join(here, 'stage', 'THIRD-PARTY-NOTICES.txt'), `Suprasuta Questionnaire uses the following parts, with thanks to the people who made them.\nElectron and Chromium: see LICENSE.electron.txt and LICENSES.chromium.html beside the app.\n\n${text.join('\n' + '-'.repeat(72) + '\n')}`);
  const bad = readdirSync(stage, { recursive: true }).filter((f) => /signin\.local|gaze-picture|\.db$|master\.|(^|[\\/])\.env/i.test(f)); if (bad.length) throw new Error('Private files must not be packed: ' + bad.join(', '));
  console.log(`Staged ${pkg.version} for ${plat} ${cpu}, with ${text.length} licences`);
}
const pack = (target, cpu, env = {}) => { const r = spawnSync(process.execPath, [path.join(here, 'node_modules', 'electron-builder', 'cli.js'), '--projectDir', 'stage/app', '--config', '../../electron-builder.yml', plat === 'win32' ? '--win' : '--linux', target, '--' + cpu, '--publish', 'never', `-c.appId=${ID}`, `-c.productName=${NAME}`, `-c.nsis.shortcutName=${NAME}`, ...(trial ? ['-c.directories.output=../../release/trial'] : [])], { cwd: here, stdio: 'inherit', env: { ...process.env, SQ_RELEASE: pkg.version, ...env } }); return r.status === 0; };

if (has('stage')) await stageApp(arch);
else if (has('installer') || has('dir')) { await stageApp(arch); if (!pack(has('dir') ? 'dir' : 'nsis', arch)) process.exit(1); }
else if (has('store')) {
  const kits = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin', kit = existsSync(kits) && readdirSync(kits).filter((v) => existsSync(path.join(kits, v, process.arch, 'makeappx.exe'))).sort().at(-1), tools = kit && path.join(kits, kit, process.arch);
  if (tools) console.log('Using the Windows SDK in ' + tools);
  for (const cpu of ['arm64', 'x64']) { await stageApp(cpu); if (!pack('appx', cpu, tools ? { ELECTRON_BUILDER_WINDOWS_KITS_PATH: tools } : {})) process.exit(1); }
} else console.log('Say what to build: --installer, --store or --stage');
