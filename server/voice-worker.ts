// Runs Whisper away from the main program, so the app stays responsive while it listens.
import { parentPort, workerData } from 'node:worker_threads';
import { env, pipeline } from '@huggingface/transformers';
import { split } from './voice.ts';
env.allowRemoteModels = false; env.localModelPath = workerData.dir; env.useFSCache = false;
const asr = pipeline('automatic-speech-recognition', workerData.model, { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } as any });
asr.catch((e) => { throw e; });
parentPort!.on('message', async ({ id, audio, language }) => {
  try {
    const p = await asr, out: string[] = [];
    for (const part of split(audio)) { const r: any = await p(part, { language, task: 'transcribe' } as any); out.push(String(r.text).trim()); }
    parentPort!.postMessage({ id, text: out.filter(Boolean).join(' ') });
  } catch (e) { parentPort!.postMessage({ id, error: (e as Error).message }); }
});
