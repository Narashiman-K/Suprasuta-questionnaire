// The narrator of Suprasuta Audiobook Studio (Kokoro), speaking on this device. Nothing that it says is sent anywhere.
import { Worker } from 'node:worker_threads';
import { wav } from './kokoro-say.ts';
import { ModelFiles } from './voice.ts';
import { NARRATOR_MODELS } from './voice-models.ts';
export class NeedsVoice extends Error { statusCode = 409; constructor() { super('NEEDS_VOICE'); } }
export class Narrator extends ModelFiles {
  #w: Worker | null = null; #model = ''; #n = 0; #wait = new Map<number, { ok: (x: Float32Array) => void; no: (e: Error) => void }>(); #idle: NodeJS.Timeout | null = null;
  constructor(dir: string, models = NARRATOR_MODELS) { super(dir, models); }
  /** The best voice that is here. */
  best() { return this.models.find((m) => this.ready(m.id))?.id ?? null; }
  async say(voice: string, text: string): Promise<Buffer> {
    const model = this.best(); if (!model) throw new NeedsVoice(); if (this.#idle) clearTimeout(this.#idle); if (this.#model !== model) this.#close();
    if (!this.#w) {
      this.#model = model; const w = (this.#w = new Worker(new URL(import.meta.url.endsWith('.ts') ? './narrator-worker.ts' : './narrator-worker.mjs', import.meta.url), { workerData: { dir: this.dir, model, kind: 'narrator' } }));
      const fail = (m: string) => { if (this.#w === w) { this.#w = null; this.#model = ''; } for (const [i, x] of this.#wait) { this.#wait.delete(i); x.no(new Error(m)); } };
      w.on('message', (m: any) => { const x = this.#wait.get(m.id); this.#wait.delete(m.id); m.error ? x?.no(new Error(m.error)) : x?.ok(m.audio); }); w.on('error', (e: any) => fail(e.message)); w.on('exit', () => { if (this.#w === w) fail('The voice stopped.'); });
    }
    const id = ++this.#n; try { return wav(await new Promise<Float32Array>((ok, no) => { this.#wait.set(id, { ok, no }); this.#w!.postMessage({ id, text, voice }); })); } finally { if (!this.#wait.size) { this.#idle = setTimeout(() => this.#close(), 120_000); this.#idle.unref(); } } // the memory is given back after two quiet minutes
  }
  override letGo(id: string) { if (this.#model === id) this.#close(); }
  #close() { const w = this.#w; this.#w = null; this.#model = ''; for (const [i, x] of this.#wait) { this.#wait.delete(i); x.no(new Error('The voice stopped.')); } void w?.terminate(); }
  stop() { if (this.#idle) clearTimeout(this.#idle); this.#close(); }
}
