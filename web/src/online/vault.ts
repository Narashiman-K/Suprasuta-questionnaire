// Small secrets of this browser: sign-in tickets and the key that locks AI keys. They are locked with a key the browser itself will never hand out, not even to this app's own code.
import { device } from '../remember.ts';
let k: Promise<CryptoKey> | null = null;
const key = () => (k ??= (async () => { const had = await device.get<CryptoKey>('lock'); if (had) return had; const n = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await device.set('lock', n); return (await device.get<CryptoKey>('lock')) ?? n; })());
export async function lock(name: string, v: unknown) { const iv = crypto.getRandomValues(new Uint8Array(12)), d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) }, await key(), new TextEncoder().encode(JSON.stringify(v))); await device.set('sealed:' + name, { iv, d }); }
export async function unlock<T>(name: string): Promise<T | null> { const x = await device.get<{ iv: Uint8Array<ArrayBuffer>; d: ArrayBuffer }>('sealed:' + name); if (!x) return null; try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.iv, additionalData: new TextEncoder().encode(name) }, await key(), x.d))); } catch { return null; } }
export const throwAway = (name: string) => device.drop('sealed:' + name);
