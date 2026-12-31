import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { open, rm, writeFile } from 'node:fs/promises';
import { hashFile, type Library } from './library.ts';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import { AiError, listModels } from './ai/llm.ts';
import { PROVIDERS, isFree } from './ai/providers.ts';
import { NoAiError, type Router } from './ai/router.ts';
import { newId, now, type Db, type Row } from './db.ts';
import { Jobs, insertQuestion } from './jobs.ts';
import { covers } from './learn/builtin.ts';
import { BrainIn, DRILL_KINDS } from './learn/brain.ts';
import { CATALOGUE } from '../shared/catalogue.ts';
import { review } from './learn/schedule.ts';
import { nextLength } from './learn/focus-plan.ts';
import { sentences, wordsOf } from './learn/text.ts';
import { DIFFICULTIES, LEVELS } from './learn/levels.ts';
import { markChoice, markChoices, markWritten } from './learn/mark.ts';
import { tutor, writeOptions, writeQuestions } from './learn/questions.ts';
import type { Marking, Option } from './learn/types.ts';
import { SignIn, type SignInProvider } from './oauth.ts';
import { checkKeyShape, checkPassword, hashPassword, redact, sha, token } from './secrets.ts';
import { NotFound, Study } from './study.ts';
import { teachRoutes } from './teach.ts';
import { caseRoutes } from './cases.ts';
import { isFeature, PURPOSES } from '../shared/features.ts';
import { welcomeRoutes } from './welcome.ts';
import { examRoutes, ideasFor } from './exams.ts';
import { Access, adminRoutes, off } from './admin.ts';
import { companionRoutes, Door } from './companion.ts';
import { Reminders, taskRoutes } from './tasks.ts';
import { soundRoutes } from './sounds.ts';
import { DEVICE, guideOf, speechRoutes, whisperOf } from './speech.ts';
import { HEART, isNarrator } from '../shared/guidance.ts';
import { KeyShare } from './key-share.ts';
import { Narrator } from './narrator.ts';
import { fileRoutes, ProfileFolder } from './files.ts';
import { progressRoutes } from './progress.ts';
import { groqWhisper, hasSpeech, MAX_SECONDS, RATE, readWav, VoiceError, type LocalWhisper } from './voice.ts';
import { execFile } from 'node:child_process';
import { type Desktop } from './desktop.ts';
import { promisify } from 'node:util';
import type { Sync } from './sync.ts';

export type Deps = { db: Db; router: Router; study: Study; jobs: Jobs; lib: Library; signIn: SignIn; voice: LocalWhisper; dataDir: string; webDir: string; port: number; reminders?: Reminders; folder?: ProfileFolder; desktop?: Desktop; online?: boolean; sync?: Sync; keys?: KeyShare; narrator?: Narrator; /** For things that belong to this device alone: voices and what they have spoken. */ localDir?: string };
declare module 'fastify' { interface FastifyRequest { profile: string } }
class Bad extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }
const KINDS: Record<string, string> = { '.pdf': 'pdf', '.docx': 'docx', '.epub': 'epub', '.txt': 'txt', '.md': 'md', '.markdown': 'md' };
const DAYS30 = 30 * 86_400_000;

export async function buildApp(d: Deps) {
  const { db, router, study, jobs, lib, signIn, voice } = d;
  const app = Fastify({ logger: false, bodyLimit: 5_000_000, trustProxy: false });
  await app.register(multipart, { limits: { files: 1, fileSize: 4e9, fields: 6 } });
  const files = path.join(d.dataDir, 'files'), access = new Access(db), door = new Door(db); router.cloudFor = (p) => access.can(p, 'cloud');
  const need = (req: FastifyRequest, feature: string) => { if (!access.can(req.profile, feature)) throw new Bad(off(feature), 403); };

  const pkg = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { version: string; release?: string }, VERSION = pkg.release ?? pkg.version; // yyyymmdd.main.minor; Windows itself only accepts small numbers, so its package carries both

  // Only this computer's own browser page may talk to the app: the address, the origin and a custom header are all checked.
  const hosts = new Set([`localhost:${d.port}`, `127.0.0.1:${d.port}`]);
  app.addHook('onRequest', async (req, reply) => {
    reply.headers({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'permissions-policy': 'microphone=(self), camera=(), geolocation=()', 'cache-control': req.url.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-store',
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" });
    if (!hosts.has(req.headers.host ?? '')) return reply.code(403).send({ error: 'This app only answers on this computer.' });
    const guest = door.knock(req); if (guest) { // the browser extension, with its own pass and a few addresses only
      if ('error' in guest) return reply.code(guest.status).send({ error: guest.error }); if (!guest.profile) return; const no = access.stops(guest.profile, req.method, req.url.split('?')[0]); if (no) return reply.code(403).send({ error: no, off: true }); req.profile = guest.profile; return;
    }
    if (d.desktop && !d.desktop.ours(req.headers['x-suprasuta-window'])) {
      const q = req.query as Record<string, string>, back = req.method === 'GET' && /^\/(oauth\/callback)?\?/.test(req.url) && signIn.waiting(q?.state);
      if (back) d.desktop.tell('signin', req.url);
      return reply.code(back ? 200 : 403).header('x-suprasuta-app', '1').type('text/html; charset=utf-8').send(`<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Suprasuta Questionnaire</title><body style="font:18px/1.6 'Segoe UI',sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color-scheme:light dark"><h1 style="font-size:1.5rem">${back ? 'Thank you. You can close this page.' : 'Suprasuta Questionnaire is open as a Windows app.'}</h1><p>${back ? 'Go back to the Suprasuta Questionnaire window to carry on.' : 'Please use its own window. This address works again when the app is closed.'}</p></body></html>`);
    }
    if (!req.url.startsWith('/api/')) return;
    const o = req.headers.origin;
    if (o && !hosts.has(o.replace(/^http:\/\//, ''))) return reply.code(403).send({ error: 'Request refused.' });
    if (req.method !== 'GET' && req.headers['x-suprasuta'] !== '1') return reply.code(403).send({ error: 'Request refused.' });
    const at = req.url.split('?')[0], shut = (p: string | null) => access.stops(p, req.method, at); // what an administrator switched off is refused here, for every address
    if (/^\/api\/admin\b/.test(at)) return; // guards itself, see admin.ts
    if (/^\/api\/(session|profiles|login|signin)\b/.test(at)) { const no = shut(null); return no ? reply.code(403).send({ error: no }) : undefined; }
    const p = who(req);
    if (!p) return reply.code(401).send({ error: 'Please sign in.' });
    const no = shut(p); if (no) return reply.code(403).send({ error: no, off: true });
    req.profile = p;
  });
  app.setErrorHandler((e: any, _req, reply) => {
    const status = e instanceof NotFound ? 404 : e instanceof Bad ? e.status : e instanceof z.ZodError ? 400 : e instanceof NoAiError ? 503 : e instanceof AiError ? 502 : e instanceof VoiceError ? 422 : e.statusCode && e.statusCode < 500 ? e.statusCode : 500;
    if (status === 500) console.error('Unexpected error:', redact(String(e.stack ?? e)));
    reply.code(status).send({ error: status === 500 ? 'Something went wrong. Your saved work is safe.' : e instanceof z.ZodError ? 'Some of the details were not valid.' : redact(e.message) });
  });

  const cookie = (req: FastifyRequest, name: string) => req.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1);
  const setCookie = (reply: FastifyReply, name: string, v: string, age: number) => reply.header('set-cookie', `${name}=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}`);
  const who = (req: FastifyRequest): string | null => { const t = cookie(req, 'sq'); return t ? (db.one('SELECT profile_id FROM logins WHERE token_hash=? AND expires_at>?', sha(t), Date.now())?.profile_id ?? null) : null; };
  const login = (reply: FastifyReply, profile: string) => { const t = token(); db.run('DELETE FROM logins WHERE expires_at<?', Date.now()); db.insert('logins', { token_hash: sha(t), profile_id: profile, expires_at: Date.now() + DAYS30 }); setCookie(reply, 'sq', t, DAYS30 / 1000); };
  const nameFree = (n: string) => { let x = n, i = 2; while (db.one('SELECT 1 x FROM profiles WHERE name=?', x)) x = `${n} ${i++}`; return x; };

  // Anything that changes a book, its questions or its answers refreshes that book's saved folder a moment later.
  app.addHook('onResponse', async (req, reply) => {
    if (req.method === 'GET' || reply.statusCode >= 300 || !req.profile) return;
    const m = req.url.match(/^\/api\/(documents|questions|attempts|concepts)\/([0-9a-f-]{36})/); if (!m) return;
    const doc = m[1] === 'documents' ? m[2] : db.one(`SELECT document_id d FROM ${m[1]} WHERE id=?`, m[2])?.d;
    if (doc) lib.touch(doc);
  });

  // ---------- profiles and sign-in
  const Password = z.string().min(8, 'Use at least 8 characters.').max(200);
  /** A new person is asked what they are here for. Somebody who already has something here is not. */
  const welcome = (p: string) => access.mine(p) === null && !['SELECT 1 x FROM documents WHERE profile_id=? LIMIT 1', 'SELECT 1 x FROM habits WHERE profile_id=? LIMIT 1', 'SELECT 1 x FROM brain WHERE profile_id=? LIMIT 1', 'SELECT 1 x FROM tasks WHERE profile_id=? LIMIT 1'].some((q) => db.one(q, p));
  app.get('/api/session', async (req) => {
    const p = who(req), r = p ? db.one('SELECT id, name, pass_hash IS NOT NULL has_password FROM profiles WHERE id=?', p) : null;
    const fx = access.of(p); return { version: VERSION, online: !!d.online, features: fx.on, may: fx.may, why: p ? fx.why : undefined, audience: fx.audience, own: fx.own, welcome: p ? welcome(p) : false, chosen: p ? !access.everybody().audience && !access.person(p).audience : true, admin: !!db.one('SELECT 1 x FROM admins'), profile: r ? { ...r, linked: db.all('SELECT provider, email FROM identities WHERE profile_id=?', p!) } : null, profiles: db.all('SELECT name, pass_hash IS NOT NULL has_password FROM profiles ORDER BY name'), google: signIn.available('google'), microsoft: signIn.available('microsoft') };
  });
  app.post('/api/profiles', async (req, reply) => {
    const b = z.object({ name: z.string().trim().min(1).max(60), password: z.string() }).parse(req.body);
    const pw = Password.safeParse(b.password); if (!pw.success) throw new Bad(pw.error.issues[0].message);
    if (db.one('SELECT 1 x FROM profiles WHERE name=?', b.name)) throw new Bad('That profile name is already used.');
    const id = newId(); db.insert('profiles', { id, name: b.name, pass_hash: await hashPassword(b.password), created_at: now() });
    login(reply, id); return { ok: true };
  });
  const tries = new Map<string, { n: number; until: number }>();
  app.post('/api/login', async (req, reply) => {
    const b = z.object({ name: z.string().max(60), password: z.string().max(200) }).parse(req.body), key = b.name.toLowerCase(), t = tries.get(key);
    if (t && t.until > Date.now()) throw new Bad(`Too many wrong tries. Wait ${Math.ceil((t.until - Date.now()) / 1000)} seconds.`, 429);
    const p = db.one('SELECT * FROM profiles WHERE name=?', b.name);
    if (!(await checkPassword(b.password, p?.pass_hash ?? null))) { const n = (t?.n ?? 0) + 1; tries.set(key, { n, until: n >= 5 ? Date.now() + Math.min(600_000, 15_000 * 2 ** (n - 5)) : 0 }); throw new Bad('The name or password is not right.', 401); }
    tries.delete(key); login(reply, p!.id); return { ok: true };
  });
  app.post('/api/session/end', async (req, reply) => { const t = cookie(req, 'sq'); if (t) db.run('DELETE FROM logins WHERE token_hash=?', sha(t)); setCookie(reply, 'sq', '', 0); return { ok: true }; });
  app.post('/api/signin/:provider', async (req, reply) => {
    const provider = z.enum(['google', 'microsoft']).parse((req.params as any).provider) as SignInProvider;
    const b = token(); setCookie(reply, 'sq_flow', b, 600);
    return { url: signIn.start(provider, d.port, b, (req.body as any)?.link ? who(req) : null) };
  });
  const back = async (req: FastifyRequest, reply: FastifyReply) => {
    const q = req.query as Record<string, string>;
    try {
      if (q.error || !q.code) throw new Error('The sign-in was cancelled.');
      const r = await signIn.finish(q.state, q.code, cookie(req, 'sq_flow') ?? '');
      const have = db.one('SELECT profile_id FROM identities WHERE provider=? AND subject=?', r.provider, r.subject)?.profile_id;
      if (r.linkTo && have && have !== r.linkTo) throw new Error('That account already belongs to another profile here.');
      let id = have ?? r.linkTo;
      if (!id) { if (!access.can(null, 'join')) throw new Error(off('join')); id = newId(); db.insert('profiles', { id, name: nameFree(r.name), pass_hash: null, created_at: now() }); }
      if (!have) db.insert('identities', { provider: r.provider, subject: r.subject, profile_id: id, email: r.email });
      login(reply, id); return reply.redirect('/');
    } catch (e) { return reply.redirect(`/?signin=${encodeURIComponent(redact((e as Error).message).slice(0, 200))}`); }
  };
  app.get('/oauth/callback', back);
  app.post('/api/me/password', async (req) => {
    const b = z.object({ current: z.string().max(200).default(''), next: z.string() }).parse(req.body), p = db.one('SELECT * FROM profiles WHERE id=?', req.profile)!;
    if (p.pass_hash && !(await checkPassword(b.current, p.pass_hash))) throw new Bad('Your current password is not right.');
    const pw = Password.safeParse(b.next); if (!pw.success) throw new Bad(pw.error.issues[0].message);
    db.run('UPDATE profiles SET pass_hash=? WHERE id=?', await hashPassword(b.next), req.profile);
    db.run('DELETE FROM logins WHERE profile_id=? AND token_hash<>?', req.profile, sha(cookie(req, 'sq')!)); return { ok: true };
  });
  app.post('/api/me/delete', async (req, reply) => {
    const p = db.one('SELECT name FROM profiles WHERE id=?', req.profile)!;
    if ((req.body as any)?.confirm !== p.name) throw new Bad('Type the profile name exactly to delete it.');
    const mine = db.all('SELECT id, folder, root FROM documents WHERE profile_id=?', req.profile), loose = lib.saved(req.profile).filter((x) => x.owner === req.profile);
    for (const f of loose) lib.eraseSaved(req.profile, f.key); try { folder.erase(req.profile); } catch { /* a file is open elsewhere; the records in the app still go */ }
    db.run('DELETE FROM profiles WHERE id=?', req.profile);
    for (const f of mine) { await jobs.release(f.id); lib.forget(f.id); lib.erase(f.folder, f.root); }
    setCookie(reply, 'sq', '', 0); return { ok: true };
  });
  app.get('/api/me/export', async (req, reply) => {
    const p = req.profile, t = (s: string) => db.all(s, p);
    reply.header('content-disposition', 'attachment; filename="suprasuta-questionnaire-export.json"');
    return { exported: now(), note: 'API keys and passwords are never exported.', profile: db.one('SELECT name, created_at FROM profiles WHERE id=?', p), settings: t('SELECT key, value FROM settings WHERE profile_id=?'), documents: t('SELECT id, title, kind, pages, created_at FROM documents WHERE profile_id=?'),
      concepts: t('SELECT c.* FROM concepts c JOIN documents d ON d.id=c.document_id WHERE d.profile_id=?'), questions: t('SELECT q.* FROM questions q JOIN documents d ON d.id=q.document_id WHERE d.profile_id=?'), cases: t('SELECT c.*, (SELECT json_group_array(question_id) FROM case_questions x WHERE x.case_id=c.id) questions FROM cases c JOIN documents d ON d.id=c.document_id WHERE d.profile_id=?'), attempts: t('SELECT * FROM attempts WHERE profile_id=?'), exams: t('SELECT * FROM exams WHERE profile_id=?'), examObjectives: t('SELECT o.*, (SELECT json_group_array(concept_id) FROM objective_ideas x WHERE x.objective_id=o.id) ideas FROM objectives o JOIN exams e ON e.id=o.exam_id WHERE e.profile_id=?'), mockExams: t('SELECT x.* FROM papers x JOIN exams e ON e.id=x.exam_id WHERE e.profile_id=?'), mockExamAnswers: t('SELECT y.* FROM paper_questions y JOIN papers x ON x.id=y.paper_id JOIN exams e ON e.id=x.exam_id WHERE e.profile_id=?'), focus: t('SELECT * FROM focus WHERE profile_id=?'), drills: t('SELECT * FROM drills WHERE profile_id=?'), brain: t('SELECT * FROM brain WHERE profile_id=?'), taskLists: t('SELECT * FROM task_lists WHERE profile_id=?'), tasks: t('SELECT * FROM tasks WHERE profile_id=?'), habits: t('SELECT * FROM habits WHERE profile_id=?'), habitLog: t('SELECT l.* FROM habit_log l JOIN habits h ON h.id=l.habit_id WHERE h.profile_id=?'), changes: t('SELECT * FROM changes WHERE profile_id=?'), days: t('SELECT * FROM days WHERE profile_id=?'),
      schedule: t('SELECT s.concept_id, s.due FROM schedule s JOIN concepts c ON c.id=s.concept_id JOIN documents d ON d.id=c.document_id WHERE d.profile_id=?'), misconceptions: t('SELECT m.* FROM misconceptions m JOIN concepts c ON c.id=m.concept_id JOIN documents d ON d.id=c.document_id WHERE d.profile_id=?') };
  });

  // ---------- settings and AI
  const Settings = z.object({ difficulty: z.enum(DIFFICULTIES as [string, ...string[]]), dailyTokens: z.number().int().min(10_000).max(50_000_000), ollamaModel: z.string().max(100), ollamaFallback: z.boolean(), prefer: z.enum(['free', 'order']), theme: z.enum(['auto', 'light', 'dark']), voice: z.enum(['whisper-small', 'whisper-base', 'cloud']), toasts: z.boolean(), affirmations: z.array(z.string().trim().min(1).max(200)).max(30), guideVoice: z.string().refine(isNarrator), purposes: z.array(z.enum(PURPOSES.map((p) => p.id) as [string, ...string[]])).max(PURPOSES.length), parts: z.record(z.string().refine(isFeature), z.enum(['on', 'off'])), wish: z.string().trim().max(200), affirmationLists: z.array(z.object({ name: z.string().trim().min(1).max(60), lines: z.array(z.string().trim().min(1).max(200)).min(1).max(30) })).max(30), whisperVoice: z.string().refine((v) => !v || isNarrator(v) || DEVICE.test(v)), allowRelay: z.boolean(),
    weights: z.object({ correctness: z.number().min(0).max(100), coverage: z.number().min(0).max(100), reasoning: z.number().min(0).max(100), clarity: z.number().min(0).max(100), application: z.number().min(0).max(100) }).refine((w) => w.correctness + w.coverage > 0) }).partial();
  app.get('/api/settings', async (req) => { const x: any = { allowRelay: false, difficulty: 'adaptive', dailyTokens: 300_000, ollamaModel: '', ollamaFallback: false, prefer: 'free', theme: 'auto', voice: 'whisper-small', toasts: true, affirmations: [], affirmationLists: [], wish: '', parts: {}, guideVoice: HEART, whisperVoice: '', purposes: [], ...Object.fromEntries(db.all("SELECT key, value FROM settings WHERE profile_id=? AND key NOT LIKE 'library%' AND key NOT LIKE 'list:%' AND key<>'focusPlan'", req.profile).map((r) => [r.key, JSON.parse(r.value)])), weights: study.weights(req.profile) }; x.guideVoice = guideOf(x.guideVoice); x.whisperVoice = whisperOf(x.whisperVoice); return x; });
  app.put('/api/settings', async (req) => { for (const [k, v] of Object.entries(Settings.parse(req.body))) db.run('INSERT INTO settings VALUES(?,?,?) ON CONFLICT(profile_id,key) DO UPDATE SET value=excluded.value', req.profile, k, JSON.stringify(v)); return { ok: true }; });
  app.get('/api/ai', async (req) => ({
    providers: Object.values(PROVIDERS).map(({ freeModel: _f, baseUrl: _b, api: _a, ...p }) => p), ollama: await router.ollamaModels(), usedToday: router.usedToday(req.profile),
    keys: db.all('SELECT id, provider, label, last4, model, allow_paid, enabled, priority, state, note, cooldown_until FROM api_keys WHERE profile_id=? ORDER BY priority', req.profile).map((k) => ({ ...k, state: k.cooldown_until && k.cooldown_until < Date.now() && k.state !== 'invalid' ? 'ok' : k.state, free: isFree(k.provider, k.model) })),
    usage: db.all('SELECT provider, count(*) calls, sum(input) input, sum(output) output FROM usage WHERE profile_id=? AND at>=? GROUP BY provider', req.profile, new Date(Date.now() - DAYS30).toISOString()),
  }));
  const KeyIn = z.object({ provider: z.string(), key: z.string().trim(), label: z.string().trim().max(60).default(''), model: z.string().trim().max(200).default(''), account: z.string().trim().regex(/^[a-f0-9]{0,64}$/i).default(''), allowPaid: z.boolean().default(false) });
  const checkedProvider = (id: string) => { const p = PROVIDERS[id]; if (!p || p.local) throw new Bad('Unknown provider.'); if (p.unavailable) throw new Bad(p.unavailable); return p; };
  // Checks a key by asking for the provider's model list, which costs nothing. The key is not stored here.
  app.post('/api/ai/check', async (req) => {
    const b = KeyIn.parse(req.body), p = checkedProvider(b.provider), bad = checkKeyShape(b.key); if (bad) throw new Bad(bad);
    if (p.needsAccount && !b.account) throw new Bad('This provider also needs your account ID.');
    try { const models = await listModels(b.provider, b.key, router.baseFor(b.provider, b.account)); return { models: models.map((m) => ({ id: m, free: isFree(b.provider, m) })), suggested: p.model && models.includes(p.model) ? p.model : null }; }
    catch (e) { throw new Bad(e instanceof AiError && e.kind === 'auth' ? 'The provider rejected this key.' : redact((e as Error).message, [b.key])); }
  });
  app.post('/api/ai/keys', async (req) => { const b = KeyIn.parse(req.body); checkedProvider(b.provider); const bad = checkKeyShape(b.key); if (bad) throw new Bad(bad); if (!b.model) throw new Bad('Choose a model.'); return { id: router.addKey(req.profile, { ...b, extra: b.account || undefined, label: b.label || 'Key' }) }; });
  // Keys on more devices (key-share.ts). The code is given only to someone who knows the profile's password, and no address ever returns a key.
  const keys = d.keys ?? new KeyShare(db, router), confirm = async (req: FastifyRequest) => { const p = db.one('SELECT pass_hash FROM profiles WHERE id=?', req.profile)!; if (!p.pass_hash) throw new Bad('Set a password for this profile first, in Settings.'); const k = 'code:' + req.profile, t = tries.get(k); if (t && t.until > Date.now()) throw new Bad(`Too many wrong tries. Wait ${Math.ceil((t.until - Date.now()) / 1000)} seconds.`, 429); if (!(await checkPassword(z.object({ password: z.string().max(200) }).parse(req.body).password, p.pass_hash))) { const n = (t?.n ?? 0) + 1; tries.set(k, { n, until: n >= 5 ? Date.now() + Math.min(600_000, 15_000 * 2 ** (n - 5)) : 0 }); throw new Bad('That password is not right.', 400); } tries.delete(k); };
  app.get('/api/ai/share', async (req) => { keys.match(req.profile); return keys.state(req.profile); });
  app.post('/api/ai/share/start', async (req) => { await confirm(req); const code = keys.start(req.profile); void d.sync?.now(); return { code }; });
  app.post('/api/ai/share/code', async (req) => { await confirm(req); const code = keys.code(req.profile); if (!code) throw new Bad('The code is not on this device. Look on the device where you started.'); return { code }; });
  app.post('/api/ai/share/join', async (req) => { const n = keys.join(req.profile, z.object({ code: z.string().max(60) }).parse(req.body).code); if (n === null) throw new Bad('That code does not fit. Check each letter, and that this device is up to date.'); return { added: n }; });
  app.post('/api/ai/share/stop', async (req) => { keys.stop(req.profile); void d.sync?.now(); return { ok: true }; });
  const ownKey = (req: FastifyRequest) => { const k = db.one('SELECT * FROM api_keys WHERE id=? AND profile_id=?', (req.params as any).id, req.profile); if (!k) throw new NotFound('Key not found.'); return k; };
  app.patch('/api/ai/keys/:id', async (req) => {
    const k = ownKey(req), b = z.object({ enabled: z.boolean(), allowPaid: z.boolean(), move: z.enum(['up', 'down']), retry: z.boolean() }).partial().parse(req.body);
    if (b.enabled !== undefined) db.run('UPDATE api_keys SET enabled=? WHERE id=?', b.enabled ? 1 : 0, k.id);
    if (b.allowPaid !== undefined) db.run('UPDATE api_keys SET allow_paid=? WHERE id=?', b.allowPaid ? 1 : 0, k.id);
    if (b.retry) db.run("UPDATE api_keys SET state='ok', cooldown_until=0, note=NULL WHERE id=?", k.id);
    if (b.move) { const o = db.one(`SELECT id, priority FROM api_keys WHERE profile_id=? AND priority ${b.move === 'up' ? '<' : '>'} ? ORDER BY priority ${b.move === 'up' ? 'DESC' : 'ASC'} LIMIT 1`, req.profile, k.priority); if (o) { db.run('UPDATE api_keys SET priority=? WHERE id=?', o.priority, k.id); db.run('UPDATE api_keys SET priority=? WHERE id=?', k.priority, o.id); } }
    return { ok: true };
  });
  app.delete('/api/ai/keys/:id', async (req) => { db.run('DELETE FROM api_keys WHERE id=?', ownKey(req).id); return { ok: true }; });

  // ---------- documents
  // Shows as many levels of chapters as fit in a list a person can use.
  const sectionsOf = (doc: string) => {
    let level = 0, n = 0;
    for (const r of db.all('SELECT level, count(*) n FROM sections WHERE document_id=? GROUP BY level ORDER BY level', doc)) { if (n && n + r.n > 1500) break; n += r.n; level = r.level; }
    return db.all('SELECT title, level, page_from "from", page_to "to" FROM sections WHERE document_id=? AND level<=? ORDER BY idx LIMIT 3000', doc, level);
  };
  const Mode = z.enum(['cloud', 'private', 'builtin']);
  // Opens a saved folder. Passages that were still waiting for an AI come back as paused work, so nothing starts spending by itself.
  const bring = (profile: string, folder: string) => {
    const id = lib.restore(profile, folder), w = db.one("SELECT min(page) a, max(page) b FROM units WHERE document_id=? AND state='ready'", id);
    if (w?.a) db.run("UPDATE jobs SET state='paused' WHERE id=?", jobs.addPages(id, w.a, w.b));
    return id;
  };
  // The same file or text added again is recognised, and what was already built is reused. `note` says so.
  const addDoc = async (profile: string, id: string, title: string, kind: string, tmp: string, fileName: string, bytes: number, mode: string) => {
    const hash = await hashFile(tmp), have = lib.mine(profile, hash), saved = have ? undefined : lib.match(profile, hash);
    if (have || saved) { await rm(tmp, { force: true }); const old = have ?? bring(profile, saved!);
      db.run('UPDATE documents SET ai_mode=? WHERE id=?', mode, old); lib.touch(old); // the privacy choice made just now wins over the old one
      return { id: old, note: have ? 'You already have this. Its saved questions are ready, and no AI was used.' : 'You studied this before. Its saved questions were brought back without using any AI.' }; }
    const a = await lib.adopt(tmp, title, fileName, lib.chosen(profile)).catch((e) => { throw new Bad((e as Error).message); });
    db.insert('documents', { id, profile_id: profile, title: title.slice(0, 200) || 'Untitled', kind, ...a, hash, bytes, pages: 0, paged: 0, ai_mode: mode, created_at: now() }); jobs.add(id, 'scan', {}); return { id };
  };
  app.post('/api/documents', async (req) => {
    const part = await req.file(); if (!part) throw new Bad('Choose a file first.');
    const ext = path.extname(part.filename).toLowerCase(), kind = KINDS[ext]; if (!kind) throw new Bad('This file type is not supported. Use PDF, Word (.docx), EPUB, Markdown or text.');
    const mode = Mode.parse((req.query as any).mode), id = newId(), name = `${id}.${kind}`, full = path.join(files, name); // the stored name is ours, so an uploaded name can never reach the file system
    try {
      await pipeline(part.file, createWriteStream(full, { flags: 'wx' }));
      if (part.file.truncated) throw new Bad('This file is larger than 4 GB.');
      const fh = await open(full), head = Buffer.alloc(1024), { bytesRead } = await fh.read(head, 0, 1024, 0), size = (await fh.stat()).size; await fh.close();
      if (!bytesRead) throw new Bad('This file is empty.');
      if (kind === 'pdf' ? !head.includes('%PDF-') : kind === 'docx' || kind === 'epub' ? head.readUInt32LE(0) !== 0x04034b50 : head.subarray(0, bytesRead).includes(0)) throw new Bad(`This is not really a ${kind.toUpperCase()} file.`);
      return await addDoc(req.profile, id, path.basename(part.filename, path.extname(part.filename)), kind, full, path.basename(part.filename.replaceAll('\\', '/')), size, mode);
    } catch (e) { await rm(full, { force: true }); throw e; }
  });
  const addText = async (profile: string, name: string, text: string, mode: string) => { const id = newId(); await writeFile(path.join(files, `${id}.md`), text, { flag: 'wx' }); const title = name || text.replace(/^[#\s]+/, '').split(/\s+/).slice(0, 7).join(' '); return addDoc(profile, id, title, 'md', path.join(files, `${id}.md`), `${title}.md`, Buffer.byteLength(text), mode); };
  app.post('/api/documents/text', async (req) => {
    const b = z.object({ title: z.string().trim().max(200), text: z.string().trim().min(40, 'Paste at least a few sentences.').max(4_500_000), mode: Mode }).safeParse(req.body); if (!b.success) throw new Bad(b.error.issues[0].message);
    return addText(req.profile, b.data.title, b.data.text, b.data.mode);
  });
  const jobsOf = (doc: string) => db.all("SELECT id, type, payload, state, done, total, message, retry_at FROM jobs WHERE document_id=? AND state NOT IN ('done','cancelled') ORDER BY seq", doc).map((j) => ({ ...j, payload: undefined, ...(j.type === 'process' ? JSON.parse(j.payload) : {}) }));
  const docOut = (p: string, x: Row) => ({ id: x.id, title: x.title, kind: x.kind, bytes: x.bytes, pages: x.pages, paged: !!x.paged, mode: x.ai_mode, autoContinue: !!x.auto_continue, coverageMode: x.coverage_mode, editionChoice: x.edition_choice, status: x.status, error: x.error, createdAt: x.created_at, summary: study.summary(p, x.id), jobs: jobsOf(x.id) });
  app.get('/api/documents', async (req) => db.all('SELECT * FROM documents WHERE profile_id=? ORDER BY created_at DESC', req.profile).map((x) => docOut(req.profile, x)));
  app.get('/api/documents/:id', async (req) => {
    const x = study.ownDoc(req.profile, (req.params as any).id);
    return { ...docOut(req.profile, x), concepts: study.concepts(req.profile, x.id), pageMap: study.pageMap(req.profile, x.id), flags: db.one('SELECT count(*) n FROM concepts WHERE document_id=? AND flag IS NOT NULL', x.id)!.n,
      sections: sectionsOf(x.id) };
  });
  app.get('/api/documents/:id/pages/:n', async (req) => {
    const x = study.ownDoc(req.profile, (req.params as any).id), n = Number((req.params as any).n), st = study.states(req.profile, x.id);
    const links = db.all('SELECT cu.unit_id u, c.id, c.name FROM concept_units cu JOIN concepts c ON c.id=cu.concept_id JOIN units t ON t.id=cu.unit_id WHERE t.document_id=? AND t.page=?', x.id, n);
    return { page: n, note: db.one('SELECT note FROM pages_done WHERE document_id=? AND page=?', x.id, n)?.note ?? null, processed: !!db.one('SELECT 1 x FROM pages_done WHERE document_id=? AND page=?', x.id, n),
      units: db.all('SELECT id, heading, text, state, reason FROM units WHERE document_id=? AND page=? ORDER BY idx', x.id, n).map((u) => ({ ...u, concepts: links.filter((l) => l.u === u.id).map((l) => ({ id: l.id, name: l.name, state: st.get(l.id)!.state })) })) };
  });
  app.get('/api/documents/:id/file', async (req, reply) => {
    const x = study.ownDoc(req.profile, (req.params as any).id), full = lib.fileOf(x); if (!existsSync(full)) throw new NotFound('The original file is missing.');
    const { createReadStream } = await import('node:fs');
    reply.header('content-type', 'application/octet-stream').header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(x.title)}.${x.kind}`); return reply.send(createReadStream(full));
  });
  app.post('/api/documents/:id/process', async (req) => {
    const x = study.ownDoc(req.profile, (req.params as any).id); if (x.status !== 'ready') throw new Bad('This document is still being read.');
    const b = z.object({ from: z.number().int().min(1), to: z.number().int().min(1), whole: z.boolean().default(false) }).parse(req.body);
    const to = Math.min(b.to, x.pages); if (b.from > to) throw new Bad(`Choose pages between 1 and ${x.pages}.`);
    if (to - b.from >= 100 && !b.whole) throw new Bad('Please confirm that you want to process this many pages at once.');
    if (db.one('SELECT count(*) n FROM pages_done WHERE document_id=? AND page BETWEEN ? AND ?', x.id, b.from, to)!.n === to - b.from + 1 && !db.one("SELECT 1 x FROM units WHERE document_id=? AND state='ready' AND page BETWEEN ? AND ?", x.id, b.from, to)) throw new Bad('Those pages are already done, so nothing was spent on them again. Press Study for more questions on them.');
    return { job: jobs.addPages(x.id, b.from, to) };
  });
  app.patch('/api/documents/:id', async (req) => {
    const x = study.ownDoc(req.profile, (req.params as any).id), b = z.object({ title: z.string().trim().min(1).max(200), mode: Mode, autoContinue: z.boolean(), coverageMode: z.enum(['exhaustive', 'prioritised']), editionChoice: z.enum(['follow', 'continue']) }).partial().parse(req.body);
    const col = { title: 'title', mode: 'ai_mode', autoContinue: 'auto_continue', coverageMode: 'coverage_mode', editionChoice: 'edition_choice' } as const;
    for (const [k, v] of Object.entries(b)) db.run(`UPDATE documents SET ${col[k as keyof typeof col]}=? WHERE id=?`, typeof v === 'boolean' ? (v ? 1 : 0) : v, x.id);
    if (b.mode) db.run("UPDATE jobs SET state='queued', retry_at=0, message=NULL WHERE document_id=? AND state='waiting'", x.id);
    if (b.autoContinue) jobs.continueIfReady(req.profile, x.id);
    return { ok: true };
  });
  app.delete('/api/documents/:id', async (req) => { const x = study.ownDoc(req.profile, (req.params as any).id); const erase = (req.query as any).erase === '1' || x.status === 'failed';
    if (!erase) lib.save(x.id); // leaves the app, stays in its folder, and can be opened again without AI
    db.run('DELETE FROM documents WHERE id=?', x.id); await jobs.release(x.id); lib.forget(x.id); return { ok: true, later: erase && !lib.erase(x.folder, x.root) }; });
  app.get('/api/saved', async (req) => lib.saved(req.profile).map(({ owner: _o, hash: _h, ...x }) => x));
  app.post('/api/saved/open', async (req) => { const b = z.object({ folder: z.string().min(1).max(200) }).parse(req.body); if (!lib.saved(req.profile).some((x) => x.key === b.folder)) throw new NotFound('This saved folder was not found.'); return { id: bring(req.profile, b.folder) }; });
  // ---- where books are kept
  const placeOut = (p: string) => { const c = lib.chosen(p); return { path: c ?? lib.root, usual: !c, usualPath: lib.root, reachable: lib.reachable(c ?? lib.root), canBrowse: !!d.desktop || process.platform === 'win32', books: db.all('SELECT * FROM documents WHERE profile_id=? ORDER BY created_at DESC', p).map((x) => ({ id: x.id, title: x.title, file: x.file, folder: lib.dirOf(x), here: (x.root ?? null) === c })) }; };
  app.get('/api/place', async (req) => placeOut(req.profile));
  app.post('/api/place', async (req) => {
    const b = z.object({ path: z.string().max(400).nullable(), move: z.boolean().default(false) }).parse(req.body);
    let was: string | null = null; try { was = folder.dir(req.profile); } catch { /* the old place is not connected, so it stays there */ }
    try { lib.choose(req.profile, b.path); } catch (e) { throw new Bad((e as Error).message); }
    const problems: string[] = []; try { if (was) await folder.follow(req.profile, was); } catch (e) { problems.push(`Profile folder: ${(e as Error).message}`); }
    const to = lib.chosen(req.profile);
    if (b.move) for (const x of db.all('SELECT * FROM documents WHERE profile_id=?', req.profile)) { try { await jobs.release(x.id); await lib.move(x, to); } catch (e) { problems.push(`${x.title}: ${(e as Error).message}`); } }
    return { ...placeOut(req.profile), problems };
  });
  // Opens the ordinary Windows "choose a folder" window. It only returns the chosen path; nothing is changed until the learner saves it.
  let browsing = false;
  app.post('/api/place/browse', async () => {
    if (d.desktop) return { path: await d.desktop.ask<string | null>('folder') };
    if (process.platform !== 'win32') throw new Bad('Please type the path instead.'); if (browsing) throw new Bad('The folder window is already open. It may be behind the browser.');
    browsing = true;
    const script = "Add-Type -AssemblyName System.Windows.Forms; $o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false}; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Choose where Suprasuta Questionnaire keeps your books'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; if($d.ShowDialog($o) -eq 'OK'){[Console]::Write($d.SelectedPath)}";
    try { return { path: (await promisify(execFile)('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { encoding: 'utf8', timeout: 300_000 })).stdout.trim() || null }; } catch { throw new Bad('The folder window could not be opened. Please type the path instead.'); } finally { browsing = false; }
  });
  // What the "practise again" list shows: how many saved questions each choice holds.
  app.get('/api/practise', async (req) => {
    const count = (doc?: string) => Object.fromEntries((['all', 'hard', 'unanswered', 'bookmarked'] as const).map((w) => [w, study.savedSet(req.profile, doc, w).length]));
    return { all: count(), documents: db.all("SELECT id, title FROM documents WHERE profile_id=? AND status='ready' ORDER BY created_at DESC", req.profile).map((x) => ({ ...x, counts: count(x.id) })), saved: lib.saved(req.profile).map((x) => ({ folder: x.key, title: x.title, questions: x.questions })) };
  });
  app.post('/api/jobs/:id/:action', async (req) => {
    const { id, action } = req.params as any, j = db.one('SELECT j.* FROM jobs j JOIN documents d ON d.id=j.document_id WHERE j.id=? AND d.profile_id=?', id, req.profile); if (!j) throw new NotFound('Task not found.');
    const to = { pause: 'paused', resume: 'queued', retry: 'queued', cancel: 'cancelled' }[action as string]; if (!to) throw new Bad('Unknown action.');
    db.run('UPDATE jobs SET state=?, retry_at=0, tries=0, message=NULL WHERE id=?', to, id); return { ok: true };
  });

  // ---------- overview
  app.get('/api/overview', async (req) => {
    const p = req.profile, docs = db.all('SELECT * FROM documents WHERE profile_id=? ORDER BY created_at DESC', p), nowIso = new Date(study.clock()).toISOString();
    const due = db.all('SELECT c.id, c.name, c.page, s.due, d.title doc, d.id doc_id FROM schedule s JOIN concepts c ON c.id=s.concept_id JOIN documents d ON d.id=c.document_id WHERE d.profile_id=? ORDER BY s.due', p);
    const st = study.states(p), names = new Map(db.all('SELECT c.id, c.name, c.page, d.title doc, d.id doc_id FROM concepts c JOIN documents d ON d.id=c.document_id WHERE d.profile_id=?', p).map((c) => [c.id, c]));
    const group = (f: (m: any) => boolean) => [...st].filter(([, m]) => f(m)).map(([id, m]) => ({ ...names.get(id)!, id, mastery: m }));
    return { summary: study.summary(p), documents: docs.map((x) => docOut(p, x)), due: due.filter((r) => r.due <= nowIso), upcoming: due.filter((r) => r.due > nowIso).slice(0, 30), ai: await router.hasAi(p, 'cloud'), ollama: (await router.ollamaModels()).length > 0,
      gaps: { weak: group((m) => m.state === 'revise'), developing: group((m) => m.state === 'learning'), strong: group((m) => m.state === 'understood' || m.state === 'mastered'), unattempted: group((m) => m.state === 'unattempted').length },
      misconceptions: db.all('SELECT m.id, m.belief, m.times, m.resolved, c.id concept_id, c.name concept FROM misconceptions m JOIN concepts c ON c.id=m.concept_id JOIN documents d ON d.id=c.document_id WHERE d.profile_id=? ORDER BY m.resolved, m.times DESC, m.last_at DESC LIMIT 100', p) };
  });
  app.get('/api/concepts/:id', async (req) => { const c = study.ownConcept(req.profile, (req.params as any).id); return { id: c.id, name: c.name, statement: c.statement, document: c.doc_title, documentId: c.document_id, page: c.page, flag: c.flag, flagNote: c.flag_note, source: study.source(c.id), evidence: study.evidence(c.id), mastery: study.states(req.profile, c.document_id).get(c.id), due: db.one('SELECT due FROM schedule WHERE concept_id=?', c.id)?.due ?? null }; });
  app.post('/api/concepts/:id/schedule', async (req) => { const c = study.ownConcept(req.profile, (req.params as any).id), b = z.object({ days: z.number().int().min(0).max(365) }).parse(req.body); const r = db.run('UPDATE schedule SET due=? WHERE concept_id=?', new Date(study.clock() + b.days * 86_400_000).toISOString(), c.id); if (!r.changes) throw new Bad('This concept is not in the revision plan yet.'); return { ok: true }; });
  app.post('/api/concepts/:id/clear-flag', async (req) => { const c = study.ownConcept(req.profile, (req.params as any).id); db.run('UPDATE concepts SET flag=NULL, flag_note=NULL WHERE id=?', c.id); return { ok: true }; });

  // ---------- studying
  app.post('/api/study/next', async (req) => {
    const b = z.object({ doc: z.string().optional(), difficulty: z.enum(DIFFICULTIES as any), scope: z.enum(['new', 'review', 'gaps', 'concept', 'again']), which: z.enum(['all', 'hard', 'unanswered', 'bookmarked']).optional(), concept: z.string().optional(), objective: z.string().max(60).optional(), exclude: z.array(z.string()).max(20_000).default([]) }).parse(req.body) as any;
    if (b.doc) { study.ownDoc(req.profile, b.doc); if (b.scope !== 'again') jobs.continueIfReady(req.profile, b.doc); }
    if (b.concept) study.ownConcept(req.profile, b.concept);
    if (b.objective) b.among = ideasFor(study, req.profile, b.objective);
    const r = study.next(req.profile, b);
    if (r.need) jobs.wantQuestions(r.need.doc, r.need.concepts, r.need.levels);
    const work = db.one(`SELECT j.state, j.message FROM jobs j JOIN documents d ON d.id=j.document_id WHERE d.profile_id=? ${b.doc ? 'AND d.id=?' : ''} AND j.state IN ('queued','running','waiting') ORDER BY CASE j.state WHEN 'running' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END LIMIT 1`, ...(b.doc ? [req.profile, b.doc] : [req.profile]));
    return { question: r.question ? study.forAsking(r.question) : null, waiting: !r.question && (!!r.need || !!work && b.scope === 'new'), left: r.left, reason: work?.state === 'waiting' && !r.question ? work.message : r.reason };
  });
  const own = (req: FastifyRequest) => study.ownQuestion(req.profile, (req.params as any).id);
  app.post('/api/questions/:id/hint', async (req) => { const h = JSON.parse(own(req).hints), n = z.object({ n: z.number().int().min(0).max(5) }).parse(req.body).n; return { hint: h[n] ?? null }; });
  app.post('/api/questions/:id/options', async (req) => {
    const q = own(req);
    if (!q.options) {
      const o = (await study.useAi(req.profile, q.ai_mode)) && q.ai_mode !== 'builtin' ? await writeOptions(router, req.profile, q.ai_mode, { prompt: q.prompt, reference: q.reference, source: study.sourceText(q.concept_id) }) : null;
      if (!o) throw new Bad('Choices could not be written for this question. Please answer in your own words.');
      db.run('UPDATE questions SET options=? WHERE id=?', JSON.stringify(o), q.id);
    }
    return study.forAsking(db.one('SELECT * FROM questions WHERE id=?', q.id)!);
  });
  const after = (req: FastifyRequest, q: Row, m: Marking, attempt: string) => ({ attempt, marking: m, reference: q.reference, options: m.by === 'answer key' ? JSON.parse(q.options) : null, source: study.source(q.concept_id), mastery: study.states(req.profile, q.document_id).get(q.concept_id), flag: q.flag && q.edition_choice !== 'follow' ? { kind: q.flag, note: q.flag_note } : null, due: db.one('SELECT due FROM schedule WHERE concept_id=?', q.concept_id)?.due ?? null });
  app.post('/api/questions/:id/answer', async (req) => {
    const q = own(req), b = z.object({ mode: z.enum(['written', 'mcq', 'voice']), answer: z.string().max(20_000), choice: z.number().int().min(0).max(9).optional(), choices: z.array(z.number().int().min(0).max(9)).max(6).optional(), felt: z.number().int().min(1).max(4).nullable(), hints: z.number().int().min(0).max(5), reveal: z.boolean().default(false), saveTokens: z.boolean().default(false), again: z.boolean().default(false) }).parse(req.body);
    const options: Option[] | null = q.options ? JSON.parse(q.options) : null;
    let m: Marking, answer = b.answer;
    if (b.reveal) { m = { score: null, category: 'insufficient', certainty: 'high', points: [], misconceptions: [], strength: '', improve: 'You chose to see the answer. This question will come back so you can try it from memory.', parts: {}, copied: false, bookNote: null, by: 'not marked', switched: null, notice: null }; }
    else if (b.mode === 'mcq' && options && options.filter((o) => o.correct).length > 1) { const want = options.filter((o) => o.correct).length, mine = [...new Set(b.choices ?? [])]; if (mine.length !== want || mine.some((i) => !options[i])) throw new Bad(`Choose ${want} answers.`); m = markChoices(options, mine); answer = mine.sort().map((i) => options[i].text).join('; '); }
    else if (b.mode === 'mcq') { if (!options || b.choice === undefined || !options[b.choice]) throw new Bad('Choose one of the answers.'); m = markChoice(options, b.choice); answer = options[b.choice].text; }
    else {
      if (!answer.trim()) throw new Bad('Write an answer first, or choose "Show me the answer".');
      // The very same answer to an unchanged question gets the same mark back instead of paying for it twice.
      const same = q.edited ? undefined : db.all('SELECT answer, result FROM attempts WHERE question_id=? AND profile_id=? AND mode<>? AND revealed=0 ORDER BY at DESC LIMIT 30', q.id, req.profile, 'mcq').find((x) => x.answer.trim() === answer.trim() && !['builtin', 'rules'].includes(JSON.parse(x.result).by));
      if (same) m = { ...JSON.parse(same.result), switched: null, notice: 'You gave exactly this answer before, so the earlier mark was reused and no AI was needed.' };
      else m = await markWritten(router, req.profile, q.ai_mode, { prompt: study.asked(q), reference: q.reference, points: JSON.parse(q.points), level: q.level, source: study.sourceText(q.concept_id), answer, weights: study.weights(req.profile) }, { useAi: !b.saveTokens && await study.useAi(req.profile, q.ai_mode) });
    }
    const id = study.record(req.profile, q, { mode: b.mode, answer, felt: b.felt, hints: b.hints, revealed: b.reveal }, m);
    if (!b.again) jobs.continueIfReady(req.profile, q.document_id);
    return after(req, db.one('SELECT q.*, c.flag, c.flag_note, d.edition_choice FROM questions q JOIN concepts c ON c.id=q.concept_id JOIN documents d ON d.id=q.document_id WHERE q.id=?', q.id)!, m, id);
  });
  teachRoutes(app, { study, router, jobs, lib, after }); caseRoutes(app, { study, router, jobs, lib }); welcomeRoutes(app, { study, lib, files });
  examRoutes(app, { study, router, lib, grade: async (profile, q, a) => {
    const o: Option[] | null = q.options ? JSON.parse(q.options) : null, want = o?.filter((x) => x.correct).length ?? 0, mine = a.choices ?? [];
    const marking = a.mode === 'mcq' && o ? (want > 1 ? markChoices(o, mine) : markChoice(o, mine[0])) : await markWritten(router, profile, q.ai_mode, { prompt: study.asked(q), reference: q.reference, points: JSON.parse(q.points), level: q.level, source: study.sourceText(q.concept_id), answer: a.answer, weights: study.weights(profile) }, { useAi: await study.useAi(profile, q.ai_mode) });
    lib.touch(q.document_id); return { attempt: study.record(profile, q, { mode: a.mode, answer: a.mode === 'mcq' && o ? [...mine].sort().map((i) => o[i].text).join('; ') : a.answer, felt: a.felt, hints: 0, revealed: false }, marking), marking };
  } });
  companionRoutes(app, { db, door, study, access, version: VERSION, port: d.port, addText });
  adminRoutes(app, { db, access, clock: () => study.clock(), who });
  const ownAttempt = (req: FastifyRequest) => { const a = db.one('SELECT * FROM attempts WHERE id=? AND profile_id=?', (req.params as any).id, req.profile); if (!a) throw new NotFound('Answer not found.'); return a; };
  // A second examiner, from a different provider when there is one, marks again without being told the first mark. A dispute can never lower a mark.
  app.post('/api/attempts/:id/dispute', async (req) => {
    const a = ownAttempt(req), q = study.ownQuestion(req.profile, a.question_id), b = z.object({ reason: z.string().max(1000).default('') }).parse(req.body), first: Marking = JSON.parse(a.result);
    if (a.mode === 'mcq') throw new Bad('Multiple-choice answers are marked by the answer key. If the question itself is wrong, report the question.');
    if (a.disputed) throw new Bad('This answer has already had a second look.');
    if (!(await study.useAi(req.profile, q.ai_mode))) throw new Bad('A second look needs an AI. Add a key or start Ollama.');
    const second = await markWritten(router, req.profile, q.ai_mode, { prompt: study.asked(q), reference: q.reference, points: JSON.parse(q.points), level: q.level, source: study.sourceText(q.concept_id), answer: a.answer, weights: study.weights(req.profile) }, { useAi: true, avoid: first.by.split(':')[0], dispute: b.reason });
    const agree = second.category === first.category, better = (second.score ?? -1) > (first.score ?? -1);
    // When examiners disagree the kinder mark stands, but it is marked uncertain, so it is not used as proof until another answer confirms it.
    const m: Marking = better ? { ...second, certainty: agree || first.by === 'builtin' ? second.certainty : 'low' } : first;
    m.notice = `Second look by ${second.by}: ${agree ? 'it agrees with the first mark.' : better ? 'it was more favourable, so that mark now stands. Because the two disagree, another question will confirm it.' : 'it was not more favourable, so your first mark stands.'}`;
    db.run('UPDATE attempts SET score=?, category=?, certainty=?, marker=?, result=?, disputed=1 WHERE id=?', m.score, m.category, m.certainty, m.by, JSON.stringify(m), a.id);
    study.rebuildSchedule(a.concept_id);
    return after(req, q, m, a.id);
  });
  app.post('/api/attempts/:id/tutor', async (req) => {
    const a = ownAttempt(req), q = study.ownQuestion(req.profile, a.question_id), m: Marking = JSON.parse(a.result);
    if (!(await study.useAi(req.profile, q.ai_mode)) || q.ai_mode === 'builtin') throw new Bad('Step-by-step help needs an AI. Add a free key or start Ollama.');
    const options: Option[] | null = q.options ? JSON.parse(q.options) : null, wrongWhy = a.mode === 'mcq' ? options?.find((o) => o.text === a.answer)?.why : null;
    const r = await tutor(router, req.profile, q.ai_mode, { prompt: study.asked(q), reference: q.reference, source: study.sourceText(q.concept_id), answer: a.answer, gaps: m.points.filter((p) => p.verdict !== 'shown').map((p) => p.text), beliefs: wrongWhy ? [`Chose "${a.answer}"`] : m.misconceptions });
    const id = insertQuestion(db, q.document_id, q.concept_id, { level: 2, prompt: r.value.question, reference: r.value.answer, points: r.value.points, hints: [r.value.hint].filter(Boolean), options: null, recommended: 'written' }, 'tutor', q.id);
    return { simple: r.value.simple, analogy: r.value.analogy, question: study.forAsking(db.one('SELECT * FROM questions WHERE id=?', id)!), back: study.forAsking(q) };
  });
  app.post('/api/questions/:id/skip', async (req) => { const q = own(req); db.run('INSERT OR REPLACE INTO skips VALUES(?,?,?)', req.profile, q.id, now()); return { ok: true }; });
  app.get('/api/questions', async (req) => {
    const x = study.ownDoc(req.profile, String((req.query as any).doc)), sk = new Set(db.all('SELECT question_id id FROM skips WHERE profile_id=?', req.profile).map((r) => r.id));
    return db.all('SELECT q.id, q.level, q.prompt, q.reference, q.points, q.origin, q.status, q.edited, q.bookmarked, q.note, q.options IS NOT NULL mcq, c.name concept, c.id concept_id, c.page, (SELECT count(*) FROM attempts a WHERE a.question_id=q.id) attempts FROM questions q JOIN concepts c ON c.id=q.concept_id WHERE q.document_id=? ORDER BY c.idx, q.level, q.created_at', x.id).map((q) => ({ ...q, points: JSON.parse(q.points), skipped: sk.has(q.id) }));
  });
  app.patch('/api/questions/:id', async (req) => {
    const q = own(req), b = z.object({ prompt: z.string().trim().min(5).max(900), reference: z.string().trim().min(1).max(1500), points: z.array(z.string().trim().min(2).max(400)).min(1).max(6), bookmarked: z.boolean(), active: z.boolean() }).partial().parse(req.body); if (Object.keys(b).some((k) => k !== 'bookmarked')) need(req, 'edit');
    if (b.prompt || b.reference || b.points) { db.run('UPDATE questions SET prompt=?, reference=?, points=?, options=NULL, recommended=?, edited=1 WHERE id=?', b.prompt ?? q.prompt, b.reference ?? q.reference, b.points ? JSON.stringify(b.points) : q.points, 'written', q.id); }
    if (b.bookmarked !== undefined) db.run('UPDATE questions SET bookmarked=? WHERE id=?', b.bookmarked ? 1 : 0, q.id);
    if (b.active !== undefined) { db.run('UPDATE questions SET status=? WHERE id=?', b.active ? 'active' : 'retired', q.id); if (b.active) db.run('DELETE FROM skips WHERE question_id=?', q.id); }
    return { ok: true };
  });
  // "This question is wrong" or "write a different one": the old question is retired, never deleted, so the history stays honest.
  app.post('/api/questions/:id/replace', async (req) => {
    const q = own(req), b = z.object({ reason: z.string().max(500).default('') }).parse(req.body), c = db.one('SELECT * FROM concepts WHERE id=?', q.concept_id)!;
    if (q.origin === 'case' || q.origin === 'exam') throw new Bad('This question belongs to a scenario. Write a new scenario instead.');
    const existing = db.all('SELECT prompt FROM questions WHERE concept_id=?', c.id).map((r) => r.prompt), useAi = q.ai_mode !== 'builtin' && await study.useAi(req.profile, q.ai_mode);
    if (!useAi) throw new Bad('Writing a different question needs an AI. You can edit this one or switch it off instead.');
    const r = await writeQuestions(router, req.profile, q.ai_mode, [{ id: c.id, name: c.name, statement: c.statement, source: study.sourceText(c.id), levels: [q.level] }], existing, [], true);
    db.run("UPDATE questions SET status='retired', note=? WHERE id=?", b.reason || 'Replaced', q.id);
    const id = insertQuestion(db, q.document_id, c.id, r.questions[0].q, r.questions[0].origin);
    return study.forAsking(db.one('SELECT * FROM questions WHERE id=?', id)!);
  });
  // ---------- voice
  const groq = (p: string) => router.usable(p).find((k) => k.provider === 'groq');
  app.get('/api/voice', async (req) => ({ choice: router.setting(req.profile, 'voice', 'whisper-small'), models: voice.list(), cloud: !!groq(req.profile) }));
  app.post('/api/voice/models/:id', async (req) => { const { id } = req.params as any; if (!voice.list().some((m) => m.id === id)) throw new NotFound('Unknown speech model.'); void voice.download(id); return { ok: true }; });
  app.delete('/api/voice/models/:id', async (req) => { voice.remove((req.params as any).id); return { ok: true }; });
  app.addContentTypeParser('audio/wav', { parseAs: 'buffer', bodyLimit: (MAX_SECONDS + 10) * RATE * 2 }, (_r, body, done) => done(null, body));
  // The recording is used here once and forgotten. A private document's recording can only be heard on this computer.
  app.post('/api/questions/:id/hear', { bodyLimit: (MAX_SECONDS + 10) * RATE * 2 }, async (req) => {
    const q = own(req), wav = req.body as Buffer; if (!Buffer.isBuffer(wav)) throw new Bad('No recording was received.');
    const audio = readWav(wav), choice = router.setting<string>(req.profile, 'voice', 'whisper-small');
    if (!hasSpeech(audio)) throw new VoiceError('No voice was heard. Check that the right microphone is on, and try again a little closer to it.');
    let text: string, by: string;
    if (choice === 'cloud') {
      if (q.ai_mode !== 'cloud') throw new VoiceError('This document is private, so your voice may not be sent to Groq. Choose speech recognition on this computer.');
      const k = groq(req.profile); if (!k) throw new VoiceError('Add a Groq key first, or choose speech recognition on this computer.');
      text = await groqWhisper(wav, router.keyOf(k), 'en'); by = 'Groq';
    } else { voice.model = choice; text = await voice.transcribe(audio, 'english'); by = 'this computer'; }
    if (!text.trim()) throw new VoiceError('No words were recognised. Please try again.');
    return { text: text.trim(), by };
  });

  // ---------- focus sessions. Only what can be counted or what the learner says is kept; nothing here claims to measure attention itself.
  const FocusIn = z.object({ active: z.number().int().min(0).max(86_400), paused: z.number().int().min(0).max(86_400), pauses: z.number().int().min(0).max(999), answered: z.number().int().min(0).max(9999), skipped: z.number().int().min(0).max(9999), concentration: z.number().int().min(1).max(5).nullable(), goal: z.string().max(300), goal_met: z.number().int().min(0).max(2).nullable(), urges: z.number().int().min(0).max(999),
    distractions: z.array(z.object({ text: z.string().max(300), at: z.number().int().min(0) })).max(200), reflection: z.object({ understood: z.string().max(2000), difficult: z.string().max(2000), distracted: z.string().max(2000), revise: z.string().max(2000), pulls: z.array(z.string().max(20)).max(12) }).partial(), ended: z.boolean() }).partial();
  app.post('/api/focus', async (req) => { const b = z.object({ doc: z.string().nullable(), minutes: z.number().int().min(1).max(180) }).parse(req.body); if (b.doc) study.ownDoc(req.profile, b.doc); const id = newId(); db.insert('focus', { id, profile_id: req.profile, document_id: b.doc, planned: b.minutes, started_at: now() }); return { id }; });
  app.patch('/api/focus/:id', async (req) => {
    const { id } = req.params as any; if (!db.one('SELECT 1 x FROM focus WHERE id=? AND profile_id=?', id, req.profile)) throw new NotFound('Focus session not found.'); const { ended, ...b } = FocusIn.parse(req.body);
    for (const [k, v] of Object.entries(b)) db.run(`UPDATE focus SET ${k}=? WHERE id=?`, v !== null && typeof v === 'object' ? JSON.stringify(v) : (v as any), id);
    if (ended) db.run('UPDATE focus SET ended_at=coalesce(ended_at,?) WHERE id=?', now(), id); return { ok: true };
  });
  app.delete('/api/focus/:id', async (req) => { db.run('DELETE FROM focus WHERE id=? AND profile_id=?', (req.params as any).id, req.profile); return { ok: true }; });
  app.get('/api/focus', async (req) => {
    const list = db.all('SELECT f.*, d.title doc FROM focus f LEFT JOIN documents d ON d.id=f.document_id WHERE f.profile_id=? AND (f.answered>0 OR f.active>=60) ORDER BY f.started_at DESC LIMIT 100', req.profile).map((f) => ({ ...f, profile_id: undefined, reflection: JSON.parse(f.reflection), distractions: JSON.parse(f.distractions) }));
    const rated = list.filter((f: any) => f.concentration), ended = list.filter((f: any) => f.ended_at).reverse();
    const plan = router.setting<any>(req.profile, 'focusPlan', null), local = (t: string) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }, today = local(new Date(study.clock()).toISOString());
    // Progress counts days practised. A missed day costs nothing and resets nothing.
    const days = [...new Set((plan ? ended.filter((f: any) => f.started_at >= plan.startedAt) : []).map((f: any) => local(f.started_at)))], doneToday = days.includes(today);
    const pulls: Record<string, number> = {}; for (const f of list as any[]) for (const p of f.reflection.pulls ?? []) pulls[p] = (pulls[p] ?? 0) + 1;
    return { plan, day: plan ? Math.min(28, days.length + (doneToday ? 0 : 1)) : 0, daysDone: days.length, doneToday, warmedUp: !!db.one('SELECT 1 x FROM drills WHERE profile_id=? AND at>=?', req.profile, new Date(new Date(study.clock()).setHours(0, 0, 0, 0)).toISOString()), pulls,
      next: nextLength(ended.map((f: any) => ({ planned: f.planned, active: f.active, concentration: f.concentration, distractions: f.distractions.length, ended: true })), plan?.minutes ?? 10), sessions: list, totals: { sessions: list.length, minutes: Math.round(list.reduce((s, f: any) => s + f.active, 0) / 60), answered: list.reduce((s, f: any) => s + f.answered, 0), distractions: list.reduce((s, f: any) => s + f.distractions.length, 0), urges: list.reduce((s, f: any) => s + f.urges, 0), concentration: rated.length ? Math.round((10 * rated.reduce((s, f: any) => s + f.concentration, 0)) / rated.length) / 10 : null } };
  });
  const Rule = z.object({ when: z.string().trim().min(2).max(160), then: z.string().trim().min(2).max(200) });
  app.put('/api/focus/plan', async (req) => {
    const b = z.object({ why: z.string().trim().max(300), minutes: z.number().int().min(5).max(60), rules: z.array(Rule).max(12), actions: z.array(z.number().int().min(1).max(28)).max(28).default([]), restart: z.boolean().default(false) }).parse(req.body), old = router.setting<any>(req.profile, 'focusPlan', null), { restart, ...rest } = b;
    db.run('INSERT INTO settings VALUES(?,?,?) ON CONFLICT(profile_id,key) DO UPDATE SET value=excluded.value', req.profile, 'focusPlan', JSON.stringify({ ...rest, actions: restart ? [] : rest.actions, startedAt: restart || !old ? new Date(study.clock()).toISOString() : old.startedAt })); return { ok: true };
  });
  app.get('/api/drills', async (req) => db.all("SELECT kind, score, at, json_extract(detail,'$.level') level, json_extract(detail,'$.method') method FROM drills WHERE profile_id=? ORDER BY at", req.profile));
  app.post('/api/drills', async (req) => { const b = z.object({ kind: z.enum(DRILL_KINDS), score: z.number().int().min(0).max(100), detail: z.record(z.string(), z.unknown()) }).parse(req.body); if (CATALOGUE.some((c) => c.id === b.kind)) need(req, 'puzzles'); const { lines: _l, say: _s, ...d } = b.detail; db.insert('drills', { id: newId(), profile_id: req.profile, kind: b.kind, score: b.score, detail: JSON.stringify(d).slice(0, 1000), at: new Date(study.clock()).toISOString() }); return { ok: true }; });
  const reminders = d.reminders ?? new Reminders(db, () => study.clock()); reminders.allowed = (p, f) => access.can(p, f); taskRoutes(app, db, () => study.clock(), reminders);
  const folder = d.folder ?? new ProfileFolder(db, lib, () => study.clock()); progressRoutes(app, db, () => study.clock()); fileRoutes(app, db, () => study.clock(), folder);
  app.addHook('onResponse', async (req, reply) => { if (req.profile && req.method !== 'GET' && reply.statusCode < 400 && req.url.startsWith('/api/ai/keys')) keys.match(req.profile); });
  app.addHook('onResponse', async (req, reply) => { if (req.profile && req.method !== 'GET' && reply.statusCode < 400) folder.touch(req.profile); });
  // ---------- brain training. Nothing here uses AI or touches mastery.
  const brainRow = (req: FastifyRequest) => { const r = db.one('SELECT * FROM brain WHERE id=? AND profile_id=?', (req.params as any).id, req.profile); if (!r) throw new NotFound('That is not here any more.'); return r; };
  app.get('/api/brain', async (req) => { const t = study.clock(); return db.all('SELECT id, kind, data, due, at FROM brain WHERE profile_id=? AND kind NOT IN (\'teach\',\'attach\') ORDER BY at', req.profile).map((r) => ({ ...r, data: JSON.parse(r.data), isDue: !!r.due && Date.parse(r.due) <= t })); });
  app.post('/api/brain', async (req) => {
    const b = BrainIn.parse(req.body); if (db.one('SELECT count(*) n FROM brain WHERE profile_id=?', req.profile)!.n >= 5000) throw new Bad('There are too many saved items. Delete some first.');
    const id = newId(), at = new Date(study.clock()), due = b.kind === 'picture' || b.kind === 'route' ? new Date(+at + 86_400_000).toISOString() : null; db.insert('brain', { id, profile_id: req.profile, kind: b.kind, data: JSON.stringify(b.data), due, at: at.toISOString() }); return { id };
  });
  app.put('/api/brain/:id', async (req) => { const r = brainRow(req), b = BrainIn.parse({ kind: r.kind, data: (req.body as any)?.data }); db.run('UPDATE brain SET data=? WHERE id=?', JSON.stringify(b.data), r.id); return { ok: true }; });
  app.delete('/api/brain/:id', async (req) => { db.run('DELETE FROM brain WHERE id=?', brainRow(req).id); return { ok: true }; });
  app.post('/api/brain/:id/review', async (req) => { const r = brainRow(req), { how } = z.object({ how: z.enum(['forgot', 'hard', 'good']) }).parse(req.body); if (!r.due) throw new Bad('This is not something to revise.'); const n = review(r.card, { forgot: 1, hard: 2, good: 3 }[how] as any, new Date(study.clock())); db.run('UPDATE brain SET card=?, due=? WHERE id=?', n.card, n.due, r.id); db.insert('drills', { id: newId(), profile_id: req.profile, kind: 'recall', score: { forgot: 0, hard: 60, good: 100 }[how], detail: JSON.stringify({ of: r.id }), at: new Date(study.clock()).toISOString() }); return { due: n.due }; });
  // A short run of neighbouring passages, for the "read and hold" exercise. No AI, and no effect on mastery.
  app.get('/api/focus/passage', async (req) => {
    const x = study.ownDoc(req.profile, String((req.query as any).doc)), us = db.all("SELECT id, heading, text FROM units WHERE document_id=? AND state='mapped' ORDER BY page, idx", x.id); if (!us.length) throw new Bad('This material has no passages ready yet.');
    let i = Math.floor(Math.random() * Math.max(1, us.length - 2)), n = 0; const out: Row[] = []; while (i < us.length && out.length < 3 && n < 160) { out.push(us[i]); n += wordsOf(us[i].text).length; i++; } return { units: out };
  });
  app.post('/api/focus/recall', async (req) => {
    const b = z.object({ doc: z.string(), units: z.array(z.string()).min(1).max(3), text: z.string().max(10_000) }).parse(req.body), x = study.ownDoc(req.profile, b.doc);
    const lines = b.units.flatMap((u) => sentences(String(db.one('SELECT text FROM units WHERE id=? AND document_id=?', u, x.id)?.text ?? ''))).filter((s) => wordsOf(s).length >= 5).map((text) => ({ text, ok: covers(b.text, text) })); if (!lines.length) throw new Bad('This passage has nothing to compare.');
    return { lines, score: Math.round((100 * lines.filter((l) => l.ok).length) / lines.length) };
  });
  app.get('/api/levels', async () => LEVELS);

  // ---------- the page itself
  app.get('/api/sync', async () => (d.sync ? { ...d.sync.state, on: true } : { on: false }));
  app.post('/api/sync', async () => { await d.sync?.now(); return d.sync?.state ?? {}; });
  soundRoutes(app, d.dataDir); speechRoutes(app, path.join(d.localDir ?? d.dataDir, 'voice-cache'), d.narrator ?? new Narrator(path.join(d.localDir ?? d.dataDir, 'speech')));
  if (existsSync(d.webDir)) await app.register(fastifyStatic, { root: d.webDir, serve: true, wildcard: true, index: false, cacheControl: false });
  const page = async (_req: FastifyRequest, reply: FastifyReply) => existsSync(path.join(d.webDir, 'index.html')) ? reply.sendFile('index.html') : reply.code(500).send('The screens have not been built. Run: npm run build');
  app.get('/', async (req, reply) => { const q = req.query as any; return q.state && (q.code || q.error) ? back(req, reply) : page(req, reply); }); // Microsoft returns here
  app.setNotFoundHandler(async (req, reply) => (req.url.startsWith('/api/') ? reply.code(404).send({ error: 'Not found.' }) : page(req, reply)));
  return app;
}
