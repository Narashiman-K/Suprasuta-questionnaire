// Records the fixed sentences with the full studio model, once, into web/shared-files/spoken. Needs ffmpeg.   node scripts/record.ts <folder with config.json, tokenizer files and onnx/model.onnx> [voice]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { env } from '@huggingface/transformers';
import { files } from '../server/kokoro-files.ts';
import { kokoro } from '../server/kokoro.ts';
import { RECORDED, recording, SPOKEN } from '../shared/guidance.ts';
import { sayAll, wav } from '../server/kokoro-say.ts';
const dir = path.resolve(process.argv[2]), out = path.join(import.meta.dirname, '..', 'web', 'public'); env.allowRemoteModels = false; env.localModelPath = path.dirname(dir);
const tts = await kokoro(path.basename(dir), { dtype: 'fp32', device: 'cpu' }, files); let n = 0;
for (const v of process.argv[3] ? [process.argv[3]] : RECORDED) for (const t of SPOKEN) { const f = path.join(out, recording(t, v)!); if (existsSync(f)) continue; mkdirSync(path.dirname(f), { recursive: true }); const w = path.join('/tmp', `rec-${process.pid}.wav`); writeFileSync(w, wav(await sayAll(tts, t, v)));
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', w, '-af', 'loudnorm=I=-20:TP=-2:LRA=7', '-ar', '24000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '56k', '-map_metadata', '-1', f]); if (r.status) throw new Error(String(r.stderr)); n++; } console.log(`${n} recorded, ${SPOKEN.length} sentences in ${RECORDED.length} voices`);
