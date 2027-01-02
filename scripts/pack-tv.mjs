// Makes the package for LG TVs with LG's own tool and puts it beside the installer: npm run pack:tv
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const TOOL = '@webos-tools/cli@3.2.6', root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'release', 'LG TV'), q = (x) => `"${x}"`, FEW = process.argv.find((a) => a.startsWith('--pictures='))?.split('=')[1] ?? 'yantra,ram,ember';
mkdirSync(out, { recursive: true }); for (const f of readdirSync(out)) if (f.endsWith('.ipk')) rmSync(path.join(out, f)); let id = '';
// His choice: three films keep the app small. Others: npm run pack:tv -- --pictures=ram,mandala,pattern   All thirteen (about 600 MB): --pictures=all
{
  const few = FEW === 'all' ? '' : FEW;
  const dir = 'dist-tv', from = path.join(root, dir), b = spawnSync(process.execPath, [path.join(root, 'scripts/build-tv.mjs')], { stdio: 'inherit', env: { ...process.env, TV_OUT: dir, TV_SITE: 'https://questionnaire.suprasuta.in', ...(few ? { TV_FEW: few } : {}) } }); if (b.status) throw new Error('The app could not be built.'); id = JSON.parse(readFileSync(path.join(from, 'appinfo.json'), 'utf8')).id;
  // recorded sound (base64 that begins with OggS) is left out of the search: in a megabyte of letters some look like a key by chance
  for (const f of readdirSync(from)) if (/\.(js|css|html|json)$/.test(f) && /gsk_[A-Za-z0-9]{20}|AIza[\w-]{30}|GOCSPX-|PRIVATE KEY|localhost/.test(readFileSync(path.join(from, f), 'latin1').replace(/"T2dnUw[A-Za-z0-9+\/=]+"/g, ''))) throw new Error('Something that does not belong there is in ' + f);
  const r = spawnSync(process.env.ARES ? q(process.env.ARES) : `npx -y -p ${TOOL} ares-package`, [q(from), '--outdir', q(out), '--no-minify'], { shell: true, stdio: 'inherit' }); if (r.status) throw new Error('LG’s tool could not make the package.'); const made = readdirSync(out).find((f) => f.startsWith(id + '_') && f.endsWith('.ipk')); renameSync(path.join(out, made), path.join(out, 'trataka-yoga.ipk')); console.log(`package, ${FEW}: ${(statSync(path.join(out, 'trataka-yoga.ipk')).size / 1e6).toFixed(0)} MB`);
}
copyFileSync(path.join(root, 'tv/icons/icon-400.png'), path.join(out, 'icon-400 for the LG store.png')); copyFileSync(path.join(root, 'tv/HOW TO.txt'), path.join(out, 'HOW TO.txt')); writeFileSync(path.join(out, 'Install on my TV.bat'), readFileSync(path.join(root, 'tv/install.bat'), 'utf8').replaceAll('@TOOL@', TOOL).replaceAll('@ID@', id).replace(/\r?\n/g, '\r\n'));
