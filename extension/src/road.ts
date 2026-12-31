// The gaze screens are the same as in the app. There they ask the app's server; here this small file answers instead.
import { takeRoad } from '../../web/src/lib.tsx';
import { drop, get, keep, kept, names, put, spokenKey } from './keep.ts';
const KINDS = /\.(mp3|m4a|mp4|aac|ogg|opus|wav|flac|webm)$/i, MAX = 200e6;
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } }), no = (error: string, status = 400) => json({ error }, status);
async function answer(url: string, init: RequestInit = {}): Promise<Response> {
  const how = init.method ?? 'GET', at = decodeURIComponent(url.split('?')[0]), body = () => JSON.parse(String(init.body ?? '{}'));
  if (at === '/api/settings') { const { prefs } = await kept(); if (how === 'GET') return json(prefs); await keep({ prefs: { ...prefs, ...body() } }); return json({ ok: true }); }
  if (at === '/api/brain') return json(how === 'GET' ? [] : { ok: true });
  if (at === '/api/speech/models') return json({ ready: null, models: [], spoken: await names('spoken') });
  if (at === '/api/speech') { const { voice, text } = body(), b = await get('spoken', spokenKey(voice, text)); return b ? new Response(b) : no('not here', 409); }
  if (at === '/api/sounds' && how === 'GET') return json((await names('sounds')).sort((a, b) => a.localeCompare(b)));
  if (at === '/api/sounds') { const f = (init.body as FormData).get('file') as File, name = f.name.replace(/[\\/]/g, ' ').slice(0, 120); if (!KINDS.test(name)) return no('Please choose a sound file, for example MP3, M4A or WAV.'); if (f.size > MAX) return no('Please choose a sound below 200 MB.'); await put('sounds', name, f); return json({ name }); }
  if (at.startsWith('/api/sounds/')) { const name = at.slice(12); if (how === 'DELETE') { await drop('sounds', name); return json({ ok: true }); } const b = await get('sounds', name); return b ? new Response(b) : no('That sound is no longer here.', 404); }
  return no('This belongs to the app, not to the extension.', 404);
}
takeRoad(answer);
