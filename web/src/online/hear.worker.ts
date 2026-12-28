// Speech recognition in the browser: the same Whisper model as the Windows app, run by a worker that is given the files and nothing else.
import './globals.ts';
import { env, pipeline } from '@huggingface/transformers';
import { split } from '../../../server/voice.ts';
let asr: Promise<any>;
const cores = Math.max(1, Math.min(4, (navigator.hardwareConcurrency ?? 2) - 1));
onmessage = async (e: MessageEvent) => {
  if (e.data.files) {
    const { files, model } = e.data as { files: Record<string, Uint8Array<ArrayBuffer>>; model: string }; env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = '/models/'; env.useBrowserCache = false;
    (env.backends.onnx as any).wasm.wasmPaths = '/ort/'; (env.backends.onnx as any).wasm.numThreads = globalThis.crossOriginIsolated ? cores : 1; (env.backends.onnx as any).wasm.proxy = false;
    const base = `/models/${model}/`, net = fetch.bind(globalThis); globalThis.fetch = async (u: any, i?: any) => { const p = new URL(typeof u === 'string' ? u : (u.url ?? u.href), location.origin).pathname; if (!p.startsWith(base)) return net(u, i); const f = files[p.slice(base.length)]; return f ? new Response(new Blob([f]), { headers: { 'content-length': String(f.length) } }) : new Response('', { status: 404 }); };
    (env as any).fetch = globalThis.fetch; // the library keeps its own copy of fetch from when it was loaded
    asr = pipeline('automatic-speech-recognition', model, { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } as any, device: 'wasm' as any }); asr.catch(() => {}); return;
  }
  const { id, audio, language } = e.data; try { const p = await asr, out: string[] = []; for (const part of split(audio)) { const r = await p(part, { language, task: 'transcribe' }); out.push(String(r.text).trim()); } postMessage({ id, text: out.filter(Boolean).join(' ') }); } catch (x) { postMessage({ id, error: (x as Error).message }); }
};
