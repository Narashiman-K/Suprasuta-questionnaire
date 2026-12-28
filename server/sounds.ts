// Sounds the learner adds for the gaze. They stay in the data folder on this computer and are never packed into the app.
import type { FastifyInstance } from 'fastify';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { safeName } from './library.ts';
import { NotFound } from './study.ts';

const TYPE: Record<string, string> = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.webm': 'audio/webm' };
class NoSound extends Error { statusCode = 400; }

export function soundRoutes(app: FastifyInstance, dataDir: string) {
  const dir = path.join(dataDir, 'sounds'), list = () => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && TYPE[path.extname(f.name).toLowerCase()]).map((f) => f.name).sort((a, b) => a.localeCompare(b)) : []);
  const find = (n: unknown) => { const name = list().find((x) => x === n); if (!name) throw new NotFound('This sound was not found.'); return name; }; // only names from the list, so no path can be asked for
  app.get('/api/sounds', async () => list());
  app.post('/api/sounds', async (req) => {
    const p = await req.file(); if (!p) throw new NoSound('Choose a sound file first.'); const ext = path.extname(p.filename).toLowerCase(); if (!TYPE[ext]) throw new NoSound('Use a sound file such as MP3, M4A, WAV, OGG or FLAC, or an MP4 video.');
    mkdirSync(dir, { recursive: true }); const base = safeName(path.basename(p.filename, path.extname(p.filename))) || 'Sound'; let name = base + ext; for (let i = 2; existsSync(path.join(dir, name)); i++) name = `${base} ${i}${ext}`; const part = path.join(dir, name + '.part');
    try { await pipeline(p.file, createWriteStream(part)); if (p.file.truncated || statSync(part).size > 500e6) throw new NoSound('This file is larger than 500 MB.'); if (!statSync(part).size) throw new NoSound('This file is empty.'); renameSync(part, path.join(dir, name)); } catch (e) { rmSync(part, { force: true }); throw e; }
    return { name };
  });
  app.delete('/api/sounds/:name', async (req) => { rmSync(path.join(dir, find((req.params as any).name))); return { ok: true }; });
  app.get('/api/sounds/:name', async (req, reply) => {
    const name = find((req.params as any).name), f = path.join(dir, name), size = statSync(f).size, m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''); reply.type(TYPE[path.extname(name).toLowerCase()]).header('accept-ranges', 'bytes');
    if (!m) return reply.header('content-length', size).send(createReadStream(f));
    const from = Number(m[1]), to = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; if (from > to) return reply.code(416).header('content-range', `bytes */${size}`).send('');
    return reply.code(206).header('content-range', `bytes ${from}-${to}/${size}`).header('content-length', to - from + 1).send(createReadStream(f, { start: from, end: to }));
  });
}
