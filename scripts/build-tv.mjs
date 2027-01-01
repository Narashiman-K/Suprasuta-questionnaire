// Builds the LG TV app into dist-tv: npm run build:tv. The same folder becomes the package for the TV and the page /gaze-tv/ of the website.
import { build } from 'esbuild';
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const web = process.argv.includes('--web'), root = path.resolve(import.meta.dirname, '..'), out = path.join(root, web ? 'dist-web/gaze-tv' : process.env.TV_OUT ?? 'dist-tv'), version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version, site = process.env.TV_SITE ?? 'https://questionnaire.suprasuta.in', at = (f) => path.join(root, 'tv', f);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
await build({ entryPoints: [at('src/main.ts')], outfile: path.join(out, 'tv.js'), bundle: true, format: 'iife', target: 'chrome53', charset: 'utf8', legalComments: 'none', define: { __VERSION__: JSON.stringify(version), __SITE__: JSON.stringify(site) }, logLevel: 'warning' });
await build({ entryPoints: [at('tv.css')], outfile: path.join(out, 'tv.css'), bundle: true, target: 'chrome53', assetNames: '[name]', loader: { '.woff2': web ? 'file' : 'dataurl' }, logLevel: 'warning' });
copyFileSync(at('index.html'), path.join(out, 'index.html')); for (const d of ['assets', 'icons', 'thumbs']) cpSync(at(d), out, { recursive: true, filter: (f) => !f.endsWith('.woff2') && !f.includes('icon-400') });
copyFileSync(path.join(root, 'LICENSE.txt'), path.join(out, 'LICENSE.txt'));
if (!web) writeFileSync(path.join(out, 'appinfo.json'), JSON.stringify({ id: 'com.suprasuta.gaze', version, vendor: 'Suprasuta', type: 'web', main: 'index.html', title: 'Suprasuta Gaze', appDescription: 'A calm picture for your eyes, with your own affirmations', icon: 'icon-80.png', largeIcon: 'icon-130.png', bgColor: '#08090e', iconColor: '#08090e', resolution: '1920x1080', disableBackHistoryAPI: true, requiredACG: [], screenSaverProperties: { preferredType: 2 } }, null, 2) + '\n');
console.log(`TV app ${version} in ${out}`);
