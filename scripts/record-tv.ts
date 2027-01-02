// Records the TV app's sentences once, as Ogg Opus, into tv/assets/voice-<name>.js. A packaged TV app may not read its own files as data, so they travel as text in a script.   node scripts/record-tv.ts <folder of the full model> [--mine: a person's own list, tv-private/affirmations.txt, kept on this computer; --store: the wording for the package for LG's store]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { env } from '@huggingface/transformers';
import { files } from '../server/kokoro-files.ts';
import { kokoro } from '../server/kokoro.ts';
import { sayAll, wav } from '../server/kokoro-say.ts';
import { LINES, VOICE } from '../tv/src/bank.ts';
const dir = path.resolve(process.argv[2]), root = path.join(import.meta.dirname, '..'), store = process.argv.includes('--store'), mine = store || process.argv.includes('--mine'), all = mine ? [...new Set(readFileSync(path.join(root, `tv-private/affirmations${store ? '-store' : ''}.txt`), 'utf8').split('\n').map((x) => x.trim()).filter(Boolean))] : LINES, name = mine ? 'mine' : VOICE; env.allowRemoteModels = false; env.localModelPath = path.dirname(dir);
const tts = await kokoro(path.basename(dir), { dtype: 'fp32', device: 'cpu' }, files);
{ const v = VOICE, f = path.join(root, mine ? 'tv-private' : 'tv/assets', `voice-${store ? 'store' : name}.js`), had: Record<string, string> = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8').replace(/^.*?\]=/, '').replace(/;\s*$/, '')) : {}, made: Record<string, string> = {}; for (const t of all) { if (had[t]) { made[t] = had[t]; continue; } const w = `/tmp/tv-${process.pid}.wav`, o = w.replace('.wav', '.ogg'); writeFileSync(w, wav(await sayAll(tts, t, v))); const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', w, '-af', 'loudnorm=I=-20:TP=-2:LRA=7', '-ar', '48000', '-ac', '1', '-c:a', 'libopus', '-b:a', '36k', '-map_metadata', '-1', o]); if (r.status) throw new Error(String(r.stderr)); made[t] = readFileSync(o).toString('base64'); }
  writeFileSync(f, `(window.VOICE=window.VOICE||{})[${JSON.stringify(name)}]=${JSON.stringify(made)};\n`); console.log(f, Object.keys(made).length, Math.round(readFileSync(f).length / 1024) + ' KB'); }
