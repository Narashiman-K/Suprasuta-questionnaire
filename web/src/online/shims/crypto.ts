// The few pieces of node:crypto the server uses, from audited libraries that work at once, without waiting.
import { gcm } from '@noble/ciphers/aes.js';
import { scrypt as scryptNow } from '@noble/hashes/scrypt.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Buffer } from 'buffer';
const raw = (d: unknown): Uint8Array => (typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array((d as Uint8Array).buffer, (d as Uint8Array).byteOffset, (d as Uint8Array).byteLength));
const out = (b: Uint8Array, e?: string): any => { const x = Buffer.from(b); return e ? x.toString(e as any) : x; };
export function createHash(name: string) { if (name !== 'sha256') throw new Error(`No ${name} here`); const h = sha256.create(), me = { update(d: unknown) { h.update(raw(d)); return me; }, digest: (e?: string) => out(h.digest(), e), write(d: unknown) { h.update(raw(d)); }, end() {} }; return me; }
export function randomBytes(n: number) { const b = Buffer.alloc(n); globalThis.crypto.getRandomValues(b); return b; }
export const randomUUID = () => globalThis.crypto.randomUUID();
export function timingSafeEqual(a: Uint8Array, b: Uint8Array) { if (a.length !== b.length) throw new RangeError('Lengths differ'); let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }
export function scrypt(pw: string, salt: Uint8Array, len: number, o: { N: number; r: number; p: number; maxmem?: number }, done: (e: Error | null, k: Buffer) => void) { try { done(null, Buffer.from(scryptNow(raw(pw), raw(salt), { N: o.N, r: o.r, p: o.p, dkLen: len, maxmem: 2 ** 27 }))); } catch (e) { done(e as Error, Buffer.alloc(0)); } }
const only = (n: string) => { if (n !== 'aes-256-gcm') throw new Error(`No ${n} here`); };
export function createCipheriv(n: string, key: Uint8Array, iv: Uint8Array) { only(n); let aad: Uint8Array | undefined, tag = Buffer.alloc(0); const parts: Uint8Array[] = []; return { setAAD(a: Uint8Array) { aad = raw(a); }, update(d: unknown, _e?: string) { parts.push(raw(d)); return Buffer.alloc(0); }, final() { const x = gcm(raw(key), raw(iv), aad).encrypt(Buffer.concat(parts)); tag = Buffer.from(x.slice(-16)); return Buffer.from(x.slice(0, -16)); }, getAuthTag: () => tag }; }
export function createDecipheriv(n: string, key: Uint8Array, iv: Uint8Array) { only(n); let aad: Uint8Array | undefined, tag = new Uint8Array(0); const parts: Uint8Array[] = []; return { setAAD(a: Uint8Array) { aad = raw(a); }, setAuthTag(t: Uint8Array) { tag = raw(t) as any; }, update(d: Uint8Array) { parts.push(raw(d)); return Buffer.alloc(0); }, final: () => Buffer.from(gcm(raw(key), raw(iv), aad).decrypt(Buffer.concat([...parts, tag]))) }; }
