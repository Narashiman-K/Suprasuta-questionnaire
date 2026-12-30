// The narrator model (Kokoro, Apache 2.0) with our own pronunciation. The same for Windows, the browser and the recordings.
import { AutoTokenizer, StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { gunzipSync } from 'fflate';
import type { Tts } from './kokoro-say.ts';
import { Pronouncer, readWords } from './pronounce.ts';
export type Source = { /** The packed dictionary, American or British. */ words(kind: 'us' | 'gb'): Promise<Uint8Array>; voice(name: string): Promise<ArrayBuffer> };
export async function kokoro(model: string, o: { dtype: 'fp32' | 'q8'; device: 'cpu' | 'wasm' }, from: Source): Promise<Tts> {
  const [net, tokens] = await Promise.all([StyleTextToSpeech2Model.from_pretrained(model, o), AutoTokenizer.from_pretrained(model)]), voices = new Map<string, Promise<Float32Array>>(), speakers = new Map<string, Promise<Pronouncer>>();
  const once = <T>(m: Map<string, Promise<T>>, k: string, make: () => Promise<T>) => { let p = m.get(k); if (!p) { p = make(); m.set(k, p); p.catch(() => m.delete(k)); } return p; };
  return { async generate(text, { voice, speed }) {
    if (!/^[ab][fm]_[a-z]+$/.test(voice)) throw new Error('Unknown voice.'); const kind = voice[0] === 'b' ? 'gb' : 'us';
    const say = await once(speakers, kind, async () => { const b = await from.words(kind), plain = b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b; return new Pronouncer(readWords(new TextDecoder().decode(plain)), kind === 'gb'); }), style = await once(voices, voice, async () => new Float32Array(await from.voice(voice)));
    const { input_ids } = (tokens as any)(say.text(text), { truncation: true }), at = 256 * Math.min(Math.max(input_ids.dims.at(-1) - 2, 0), 509);
    const { waveform } = await (net as any)({ input_ids, style: new Tensor('float32', style.slice(at, at + 256), [1, 256]), speed: new Tensor('float32', [speed], [1]) }); return { audio: waveform.data as Float32Array };
  } };
}
