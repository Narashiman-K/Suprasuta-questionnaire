// The narrator in the browser. It is given the model by the app; the voices' own small files come from this website. Nothing else is fetched and nothing is sent.
import './globals.ts';
import { env } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import { sayAll } from '../../../server/kokoro-say.ts';
const net = fetch.bind(globalThis); let files: Record<string, Uint8Array<ArrayBuffer>> = {}, base = '/models/x/', tts: Promise<any>, last: Promise<unknown> = Promise.resolve();
const only = async (u: any, i?: any) => {
  const url = new URL(typeof u === 'string' ? u : (u.url ?? u.href), location.origin), voice = /\/voices\/([a-z]{2}_[a-z]+\.bin)$/.exec(url.pathname)?.[1]; if (voice) return net(`/kokoro/voices/${voice}`); if (url.origin !== location.origin) throw new Error('Not allowed'); if (!url.pathname.startsWith(base)) return net(u, i);
  const f = files[url.pathname.slice(base.length)]; return f ? new Response(new Blob([f]), { headers: { 'content-length': String(f.length) } }) : new Response('', { status: 404 });
};
globalThis.fetch = only as typeof fetch; (env as any).fetch = only;
onmessage = (e: MessageEvent) => {
  if (e.data.files) { files = e.data.files; base = `/models/${e.data.model}/`; env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = '/models/'; env.useBrowserCache = false; const w = (env.backends.onnx as any).wasm; w.wasmPaths = '/ort/'; w.proxy = false; w.numThreads = globalThis.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency ?? 2) - 1)) : 1; tts = KokoroTTS.from_pretrained(e.data.model, { dtype: e.data.model === 'kokoro-full' ? 'fp32' : 'q8', device: 'wasm' }); tts.then(() => { files = {}; }, () => {}); return; }
  const { id, text, voice } = e.data; last = last.then(async () => { try { const audio = await sayAll(await tts, text, voice); postMessage({ id, audio }, { transfer: [audio.buffer as ArrayBuffer] }); } catch (x) { postMessage({ id, error: (x as Error).message }); } });
};
