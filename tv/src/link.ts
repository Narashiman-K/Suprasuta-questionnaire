// How a phone hands affirmations to the TV. The TV makes a code; only the two screens that know it can read what passes. The website in between sees locked parcels under a name that says nothing.
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
export type Parcel = { text: string; of: number; rate?: number }; export type Keys = { room: string; key: Uint8Array };
const SIGNS = '23456789ABCDEFGHJKMNPQRSTVWXYZ', enc = new TextEncoder(), dec = new TextDecoder(); // 30 signs, without those that look alike
export const MAX_TEXT = 200, MAX_SECONDS = 20, LIFE = 10 * 60;
export const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export function newCode(): string { let s = ''; while (s.length < 12) for (const b of Array.from(random(24))) if (b < 240 && s.length < 12) s += SIGNS[b % 30]; return s; }
export const pretty = (c: string) => c.replace(/(.{4})(?=.)/g, '$1-');
/** What a person typed or scanned, as the plain code, or nothing. */
export const readCode = (s: string) => { const c = s.toUpperCase().replace(/[^0-9A-Z]/g, ''); return c.length === 12 && Array.from(c).every((x) => SIGNS.indexOf(x) >= 0) ? c : null; };
export function keysOf(code: string): Keys { const k = pbkdf2(sha256, enc.encode(code), enc.encode('suprasuta gaze for tv 1'), { c: 2000, dkLen: 48 }); return { room: Array.from(k.slice(0, 16)).map((b) => (b < 16 ? '0' : '') + b.toString(16)).join(''), key: k.slice(16) }; }
export const to64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x2000) s += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 0x2000))); return btoa(s); };
export const from64 = (t: string) => { const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
/** `way` and `n` are sealed in, so a parcel cannot be turned round, repeated or put in another's place. */
const label = (way: string, n: number) => enc.encode(`${way} ${n}`);
export function seal(key: Uint8Array, way: 'phone' | 'tv', n: number, head: object, body: Uint8Array = new Uint8Array(0)): string { const h = enc.encode(JSON.stringify(head)), x = new Uint8Array(4 + h.length + body.length); new DataView(x.buffer).setUint32(0, h.length); x.set(h, 4); x.set(body, 4 + h.length); const nonce = random(24), c = xchacha20poly1305(key, nonce, label(way, n)).encrypt(x), out = new Uint8Array(24 + c.length); out.set(nonce); out.set(c, 24); return to64(out); }
export function open<T>(key: Uint8Array, way: 'phone' | 'tv', n: number, t: string): { head: T; body: Uint8Array } { const b = from64(t), x = xchacha20poly1305(key, b.slice(0, 24), label(way, n)).decrypt(b.slice(24)), l = new DataView(x.buffer, x.byteOffset).getUint32(0); return { head: JSON.parse(dec.decode(x.subarray(4, 4 + l))), body: x.slice(4 + l) }; }
// ---- sound as eight-bit mu-law: half the size of plain sound, and read without any decoder, so every TV can play it
export function squeeze(x: Float32Array): Uint8Array { const out = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) { let v = Math.round(Math.max(-1, Math.min(1, x[i])) * 32767); const s = v < 0 ? 0x80 : 0; v = Math.min(32635, Math.abs(v)) + 132; let e = 7; for (let m = 0x4000; e > 0 && !(v & m); m >>= 1) e--; out[i] = ~(s | (e << 4) | ((v >> (e + 3)) & 15)) & 255; } return out; }
export function spread(b: Uint8Array): Float32Array { const out = new Float32Array(b.length); for (let i = 0; i < b.length; i++) { const u = ~b[i] & 255, v = ((((u & 15) << 3) + 132) << ((u >> 4) & 7)) - 132; out[i] = (u & 0x80 ? -v : v) / 32768; } return out; }
