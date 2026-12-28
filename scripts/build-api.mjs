// Makes the three small helpers of the website, each in one file, so the host has nothing to install or guess.
import { build } from 'esbuild';
const r = await build({ entryPoints: { voices: 'online/voices.ts', speech: 'online/speech.ts', relay: 'online/relay.ts' }, outdir: 'api/online', bundle: true, platform: 'node', format: 'esm', target: 'node20', external: ['bufferutil', 'utf-8-validate'], banner: { js: "// Made by scripts/build-api.mjs from the folder online. Change it there.\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" }, metafile: true });
for (const [f, o] of Object.entries(r.metafile.outputs)) console.log(f, Math.round(o.bytes / 1024) + ' KB');
