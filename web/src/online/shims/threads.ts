// node:worker_threads for speech recognition: the model files are handed to a separate worker, which has no other access.
import { startHear, startNarrator } from './start-hear.ts';
import { files, readFileSync } from './fs.ts';
export class Worker {
  #w: globalThis.Worker; #on: Record<string, (x: any) => void> = {};
  constructor(_u: URL, o: { workerData: { dir: string; model: string; kind?: string } }) {
    this.#w = o.workerData.kind === 'narrator' ? startNarrator() : startHear(); const base = `${o.workerData.dir}/${o.workerData.model}/`, m: Record<string, Uint8Array> = {};
    for (const f of files.all()) if (f.path.startsWith(base)) m[f.path.slice(base.length)] = new Uint8Array(readFileSync(f.path)); this.#w.onmessage = (e) => this.#on.message?.(e.data); this.#w.onerror = (e) => this.#on.error?.(new Error(e.message)); this.#w.postMessage({ model: o.workerData.model, files: m }, Object.values(m).map((x) => x.buffer));
  }
  on(n: string, f: (x: any) => void) { this.#on[n] = f; return this; }
  postMessage(m: unknown, t: Transferable[] = []) { this.#w.postMessage(m, t); }
  async terminate() { this.#w.terminate(); this.#on.exit?.(0); }
}
export const parentPort = null, workerData = null;
