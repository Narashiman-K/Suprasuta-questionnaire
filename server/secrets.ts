// Encryption, masking and redaction. Adapted from Suprasuta-Manana (src/core/secrets.ts), which stays untouched.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// AES-256-GCM. The "aad" ties each stored key to one profile and provider, so a row cannot be copied elsewhere and still open.
export function encryptSecret(plain: string, master: Buffer, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', master, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}
export function decryptSecret(blob: string, master: Buffer, aad: string): string {
  const [v, iv, tag, ct] = blob.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unrecognised encrypted key format');
  const d = createDecipheriv('aes-256-gcm', master, Buffer.from(iv, 'base64url'));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}

// The master key is itself protected by Windows (DPAPI): the file is useless on another computer or Windows account.
function dpapi(op: 'Protect' | 'Unprotect', b64: string): string {
  const script = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${op}($b,$null,'CurrentUser'))`;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { input: b64, encoding: 'utf8', windowsHide: true }).trim();
}
/** `older` is where versions up to 1.8 kept it. A key made on another computer cannot be opened here, so this one makes its own. */
export function loadMasterKey(dir: string, older?: string): Buffer {
  const win = process.platform === 'win32';
  if (older && older !== dir && !existsSync(path.join(dir, win ? 'master.dpapi' : 'master.key')) && existsSync(path.join(older, win ? 'master.dpapi' : 'master.key'))) try { const f = win ? 'master.dpapi' : 'master.key', k = loadMasterKey(older); writeFileSync(path.join(dir, f), readFileSync(path.join(older, f), 'utf8'), { mode: 0o600 }); return k; } catch { /* from another computer */ }
  const file = path.join(dir, win ? 'master.dpapi' : 'master.key');
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8').trim();
    const k = Buffer.from(win ? dpapi('Unprotect', raw) : raw, 'base64');
    if (k.length !== 32) throw new Error('The master key file is damaged.');
    return k;
  }
  const k = randomBytes(32);
  writeFileSync(file, win ? dpapi('Protect', k.toString('base64')) : k.toString('base64'), { mode: 0o600 });
  if (!win) chmodSync(file, 0o600);
  return k;
}

const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(pw: string) { const s = randomBytes(16); return `s1.${s.toString('base64url')}.${(await derive(pw, s)).toString('base64url')}`; }
export async function checkPassword(pw: string, stored: string | null) {
  const [, s, h] = (stored ?? `s1.${Buffer.alloc(16).toString('base64url')}.${Buffer.alloc(32).toString('base64url')}`).split('.');
  const ok = timingSafeEqual(await derive(pw, Buffer.from(s, 'base64url')), Buffer.from(h, 'base64url'));
  return ok && stored !== null;
}
export const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const token = () => randomBytes(32).toString('base64url');

export const maskKey = (key: string) => (key.length <= 8 ? '••••' : `••••${key.slice(-4)}`);
export function checkKeyShape(key: string): string | null {
  if (!key) return 'The key is empty.';
  if (/\s/.test(key)) return 'The key contains spaces or line breaks.';
  if (key.length < 16 || key.length > 400) return 'The key length looks wrong.';
  if (!/^[\x21-\x7e]+$/.test(key)) return 'The key contains unexpected characters.';
  return null;
}
const KEY_PATTERNS = [/sk-[A-Za-z0-9_\-]{16,}/g, /AIza[0-9A-Za-z_\-]{30,}/g, /AQ\.[A-Za-z0-9_\-.]{20,}/g, /gsk_[A-Za-z0-9]{16,}/g, /csk-[A-Za-z0-9]{16,}/g, /nvapi-[A-Za-z0-9_\-]{16,}/g, /hf_[A-Za-z0-9]{16,}/g, /xai-[A-Za-z0-9]{16,}/g];
export function redact(text: string, known: (string | null)[] = []): string {
  let out = text;
  for (const k of known) if (k && k.length >= 8) out = out.split(k).join(maskKey(k));
  for (const re of KEY_PATTERNS) out = out.replace(re, (m) => maskKey(m));
  return out.replace(/(Bearer\s+)[A-Za-z0-9_\-.+/=]{16,}/gi, '$1••••');
}
