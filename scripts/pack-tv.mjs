// Makes the package for LG TVs with LG's own tool and puts it beside the installer: npm run pack:tv
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const TOOL = '@webos-tools/cli@3.2.6', root = path.resolve(import.meta.dirname, '..'), from = path.join(root, 'dist-tv'), out = path.join(root, 'release', 'LG TV'), js = readFileSync(path.join(from, 'tv.js'), 'utf8'), info = JSON.parse(readFileSync(path.join(from, 'appinfo.json'), 'utf8'));
if (/localhost|127\.0\.0\.1/.test(js)) throw new Error('This is a test build. Run npm run build:tv first.');
for (const f of readdirSync(from)) if (/\.(js|css|html|json)$/.test(f) && /gsk_[A-Za-z0-9]{20}|AIza[\w-]{30}|GOCSPX-|PRIVATE KEY/.test(readFileSync(path.join(from, f), 'utf8'))) throw new Error('Something secret is in ' + f);
mkdirSync(out, { recursive: true }); for (const f of readdirSync(out)) if (f.startsWith('com.suprasuta.gaze_') && f.endsWith('.ipk')) rmSync(path.join(out, f));
const q = (x) => `"${x}"`, r = spawnSync(process.env.ARES ? q(process.env.ARES) : `npx -y -p ${TOOL} ares-package`, [q(from), '--outdir', q(out), '--no-minify'], { shell: true, stdio: 'inherit' }); if (r.status) throw new Error('LG’s tool could not make the package.');
const ipk = readdirSync(out).find((f) => f.endsWith('.ipk')); copyFileSync(path.join(root, 'tv/icons/icon-400.png'), path.join(out, 'icon-400 for the LG store.png')); copyFileSync(path.join(root, 'tv/HOW TO.txt'), path.join(out, 'HOW TO.txt'));
writeFileSync(path.join(out, 'Install on my TV.bat'), readFileSync(path.join(root, 'tv/install.bat'), 'utf8').replaceAll('@TOOL@', TOOL).replaceAll('@IPK@', ipk).replaceAll('@ID@', info.id).replace(/\r?\n/g, '\r\n')); console.log(path.join(out, ipk));
