// The code is public. This stops a key, a password lock or personal learning from ever becoming part of it.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
/** Never published: listed in .gitignore, or fetched and built. */
const SKIP = new Set(['node_modules', '.git', 'data', 'QnA-Built-by-apps', 'Profiles', 'resources', '_to_delete', '.vercel', 'Test learning']), BUILT = new Set(['dist', 'dist-web', 'stage', 'release']);
/** Private to the owner's computer. It may be there, as long as Git is told to leave it alone. */
const PRIVATE = path.join(ROOT, 'config', 'signin.local.json'), ours = () => files(ROOT).filter((f) => f !== PRIVATE), app = path.join(ROOT, 'windows', 'stage', 'app');
/** How the keys of the AI services look. */
export const KEY = /(?<![A-Za-z0-9_-])(gsk_[A-Za-z0-9]{24,}|AIza[A-Za-z0-9_-]{30,}|AQ\.[A-Za-z0-9_-]{24,}|csk-[A-Za-z0-9]{24,}|sk-(?:or-|ant-|proj-)?[A-Za-z0-9_-]{24,}|hf_[A-Za-z0-9]{24,}|nvapi-[A-Za-z0-9_-]{24,}|(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{24,}|github_pat_[A-Za-z0-9_]{24,}|xai-[A-Za-z0-9]{24,}|cfut_[A-Za-z0-9]{24,}|GOCSPX-[A-Za-z0-9_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/g;
const files = (dir: string, skip = SKIP): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (skip.has(e.name) ? [] : e.isDirectory() ? (dir !== path.join(ROOT, 'web', 'public') && BUILT.has(e.name) && skip === SKIP ? [] : files(path.join(dir, e.name), skip)) : [path.join(dir, e.name)]));
/** Tests use made-up keys, which say so. */
const made = (k: string) => /(test|fake|example|dummy|madeup|made-up)/i.test(k) || new Set(k.slice(5)).size < 9;
const found = (list: string[]) => list.flatMap((f) => [...fs.readFileSync(f, 'latin1').matchAll(KEY)].filter((m) => !made(m[0])).map((m) => `${path.relative(ROOT, f)}: ${m[0].slice(0, 5)}…`));
const text = (f: string) => !/\.(mp3|png|jpg|webp|ico|wasm|pdf|woff2?|onnx|node|gif)$/i.test(f);
test('no AI key is part of the code', () => { assert.deepEqual(found(ours().filter(text)), []); assert.equal('x gsk_'.concat('a1B2c3D4e5F6g7H8i9J0k1L2m3N4', ' y').match(KEY)?.length, 1, 'and one would be noticed'); });
test('no database, lock or book is part of the code', () => assert.deepEqual(ours().filter((f) => /\.(db|db-wal|db-shm|sqlite|dpapi|pem|key|epub)$|(^|[\\/])(signin\.local\.json|\.env|\.env\.local)$/i.test(f) || (/\.pdf$/i.test(f) && path.basename(f) !== 'fixture.pdf')).map((f) => path.relative(ROOT, f)), []));
test('no AI key is in the built web pages', { skip: !fs.existsSync(path.join(ROOT, 'dist-web')) }, () => assert.deepEqual(found(files(path.join(ROOT, 'dist-web'), new Set()).filter(text)), []));
test('what must stay private is on the list of files Git leaves alone', () => { const list = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/); for (const x of ['data/', 'QnA-Built-by-apps/', 'Profiles/', 'resources/', '_to_delete/', 'config/signin.local.json', '.env*', '*.db', 'windows/stage/', 'windows/release/']) assert.ok(list.includes(x), x); });
test('nothing private is in the Windows app', { skip: !fs.existsSync(app) }, () => { const all = files(app, new Set()); assert.deepEqual(all.filter((f) => /signin\.local|\.dpapi$|\.db$|\.env/i.test(path.basename(f))), []); assert.deepEqual(found(all.filter((f) => text(f) && !f.includes(`${path.sep}node_modules${path.sep}`))), []); });
test('no part with a licence that forbids selling the app is used', () => {
  const root = path.join(import.meta.dirname, ".."), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).packages; for (const n of ['phonemizer', 'msedge-tts', 'kokoro-js']) assert.ok(!(n in pkg.dependencies), n);
  const bad = Object.entries<any>(lock).filter(([n, p]) => n && !p.dev && !p.optional && !p.devOptional && /GPL|SSPL|NC/.test(String(p.license ?? '')) && !/\bOR\b/.test(p.license)).map(([n]) => n); assert.deepEqual(bad, []);
  for (const d of ['server', 'web/src', 'shared', 'online']) for (const f of fs.readdirSync(path.join(root, d), { recursive: true }) as string[]) if (/\.(ts|tsx)$/.test(f)) assert.ok(!/from '(kokoro-js|phonemizer|msedge-tts)'/.test(fs.readFileSync(path.join(root, d, f), 'utf8')), f);
});
test('every picture, sound and voice in the app has a known origin', () => {
  const root = path.join(import.meta.dirname, '..'), text = fs.readFileSync(path.join(root, 'docs', 'ORIGINS.md'), 'utf8'), known = ['web/public/spoken', 'windows/assets', 'web/public-online', 'server/words']; for (const k of known) assert.ok(text.includes(k), k);
  const lost = ['web', 'server', 'shared', 'windows/assets', 'windows/src'].flatMap((d) => (fs.readdirSync(path.join(root, d), { recursive: true }) as string[]).map((f) => `${d}/${f.replaceAll('\\', '/')}`)).filter((f) => /\.(png|jpe?g|gif|webp|svg|avif|ico|mp3|wav|ogg|m4a|mp4|webm|woff2?|ttf|otf|bin|onnx|gz)$/i.test(f) && !f.startsWith('web/dist') && f !== 'web/public/gaze-picture.jpg' && !known.some((k) => f.startsWith(k))); assert.deepEqual(lost, []);
});
