// Runs Kokoro away from the main program, one sentence after another.
import { parentPort, workerData } from 'node:worker_threads';
import { env } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import { sayAll } from './kokoro-say.ts';
env.allowRemoteModels = false; env.localModelPath = workerData.dir; env.useFSCache = false;
const tts = KokoroTTS.from_pretrained(workerData.model, { dtype: workerData.model === 'kokoro-full' ? 'fp32' : 'q8', device: 'cpu' }); tts.catch(() => {});
let last: Promise<unknown> = Promise.resolve();
parentPort!.on('message', ({ id, text, voice }) => { last = last.then(async () => { try { const audio = await sayAll((await tts) as any, text, voice); parentPort!.postMessage({ id, audio }, [audio.buffer as ArrayBuffer]); } catch (e) { parentPort!.postMessage({ id, error: (e as Error).message }); } }); });
