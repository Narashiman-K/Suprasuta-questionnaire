// Makes the package for LG TVs with LG's own tool and puts it beside the installer: npm run pack:tv
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const TOOL = '@webos-tools/cli@3.2.6', root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'release', 'LG TV'), q = (x) => `"${x}"`, FEW = 'pattern,yantra,lotus';
mkdirSync(out, { recursive: true }); for (const f of readdirSync(out)) if (f.endsWith('.ipk')) rmSync(path.join(out, f)); let id = '';
// "complete" has every film; "small" has three and draws the other pictures as it goes, for a TV without much room
for (const [name, few] of [['complete', ''], ['small', FEW]]) {
  const dir = `dist-tv${few ? '-small' : ''}`, from = path.join(root, dir), b = spawnSync(process.execPath, [path.join(root, 'scripts/build-tv.mjs')], { stdio: 'inherit', env: { ...process.env, TV_OUT: dir, TV_SITE: 'https://questionnaire.suprasuta.in', ...(few ? { TV_FEW: few } : {}) } }); if (b.status) throw new Error('The app could not be built.'); id = JSON.parse(readFileSync(path.join(from, 'appinfo.json'), 'utf8')).id;
  for (const f of readdirSync(from)) if (/\.(js|css|html|json)$/.test(f) && /gsk_[A-Za-z0-9]{20}|AIza[\w-]{30}|GOCSPX-|PRIVATE KEY|localhost/.test(readFileSync(path.join(from, f), 'latin1'))) throw new Error('Something that does not belong there is in ' + f);
  const r = spawnSync(process.env.ARES ? q(process.env.ARES) : `npx -y -p ${TOOL} ares-package`, [q(from), '--outdir', q(out), '--no-minify'], { shell: true, stdio: 'inherit' }); if (r.status) throw new Error('LG’s tool could not make the package.'); const made = readdirSync(out).find((f) => f.startsWith(id + '_') && f.endsWith('.ipk')); renameSync(path.join(out, made), path.join(out, `suprasuta-gaze-${name}.ipk`)); console.log(`${name}: ${(statSync(path.join(out, `suprasuta-gaze-${name}.ipk`)).size / 1e6).toFixed(0)} MB`);
}
copyFileSync(path.join(root, 'tv/icons/icon-400.png'), path.join(out, 'icon-400 for the LG store.png')); copyFileSync(path.join(root, 'tv/HOW TO.txt'), path.join(out, 'HOW TO.txt')); writeFileSync(path.join(out, 'Install on my TV.bat'), readFileSync(path.join(root, 'tv/install.bat'), 'utf8').replaceAll('@TOOL@', TOOL).replaceAll('@ID@', id).replace(/\r?\n/g, '\r\n'));
