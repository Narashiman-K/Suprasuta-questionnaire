// Where the narrator finds its dictionary and voices on a computer: beside the packed app, or in the project folder.
import { existsSync } from 'node:fs'; import { readFile } from 'node:fs/promises';
import type { Source } from './kokoro.ts';
const packed = new URL('../voices/', import.meta.url), voices = existsSync(packed) ? packed : new URL('../node_modules/kokoro-js/voices/', import.meta.url);
export const files: Source = { words: async (k) => new Uint8Array(await readFile(new URL(`./words/${k}.txt.gz`, import.meta.url))), voice: async (n) => { const b = await readFile(new URL(`${n}.bin`, voices)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; } };
