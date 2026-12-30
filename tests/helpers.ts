import { mkdtempSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { AiError, type Ask, type LLM } from '../server/ai/llm.ts';
import { Router } from '../server/ai/router.ts';
import { buildApp } from '../server/app.ts';
import { Db } from '../server/db.ts';
import { Jobs } from '../server/jobs.ts';
import { SignIn } from '../server/oauth.ts';
import { Library } from '../server/library.ts';
import { Study } from '../server/study.ts';
import { LocalWhisper } from '../server/voice.ts';
import { Narrator, NeedsVoice } from '../server/narrator.ts';
import { tidy, type Speaker } from '../server/speech.ts';
process.env.SQ_NO_OLLAMA = '1';

// A stand-in AI. It reads the same prompts a real one gets and gives predictable answers, so tests cost nothing.
export class FakeAi {
  calls: { provider: string; key: string | null; name: string; user: string }[] = [];
  fail: ((provider: string, key: string | null, name: string) => AiError | null) | null = null;
  over: Record<string, (user: string) => any> = {};
  make = (provider: string, model: string, key: string | null): LLM => {
    const self = this;
    return { id: `${provider}:${model}`, provider, usage: { input: 0, output: 0 }, async ask<T>(o: Ask<T>): Promise<T> {
      self.calls.push({ provider, key, name: o.name, user: o.user });
      const f = self.fail?.(provider, key, o.name); if (f) throw f;
      this.usage = { input: 100, output: 50 };
      return o.schema.parse((self.over[o.name] ?? (self as any)[o.name]).call(self, o.user));
    } };
  };
  concepts(user: string) {
    return { concepts: [...user.matchAll(/^\[(U\d+)\](?: \(under "[^"]*"\))? ([^\n]+(?:\n•[^\n]+)*)/gm)].map((m) => ({ name: m[2].split(' ').slice(0, 5).join(' '), statement: m[2].slice(0, 1200), kind: 'fact', importance: 'core', units: [m[1]], currency: 'fine', currency_note: '' })) };
  }
  questions(user: string) {
    return { questions: [...user.matchAll(/<concept id="(C\d+)" levels="([\d,]+)">\nIdea: ([^\n]*)/g)].flatMap((m) => m[2].split(',').map((l) => { const idea = m[3].split(' ').slice(0, 24).join(' ');
      return { concept: m[1], level: Number(l), question: `Level ${l} ${['', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'][Number(l)]} about ${m[1]} ${idea.split(' ').slice(0, 2).join(' ')} ${m[3].length} ${'pqrstuvwx'[Number(l)]}${l}${m[3].length}?`, answer: idea, points: [idea.slice(0, 390)], hints: ['one', 'two', 'three'], options: Number(l) <= 2 ? [1, 2, 3, 4].map((n) => ({ text: `${idea.slice(0, 60)} option ${n}`, correct: n === 1, why: `because ${n}` })) : [] }; })) };
  }
  marking(user: string) {
    const pts = [...user.matchAll(/^(P\d+):/gm)].map((m) => m[1]), bad = /WRONG/.test(user), half = /HALF/.test(user);
    return { points: pts.map((id) => ({ id, verdict: bad ? 'wrong' : half ? 'partial' : 'shown', evidence: ['S1'], note: 'a note' })), reasoning: bad ? 0 : 3, clarity: 3, application: 3, misconceptions: bad ? [{ belief: 'You think it runs only in the cloud.', evidence: ['S1'] }] : [], strength: 'Good.', improve: 'More.', certainty: 'high', learner_may_be_right: false, book_note: '' };
  }
  tutor() { return { simple: 'A simpler way to see it.', analogy: 'Like a kitchen at home.', question: 'Where does it run?', answer: 'Locally', points: ['It runs locally'], hint: 'Think place.' }; }
  /** The curious beginner of teach-back. */
  beginner(user: string) { const n = (user.match(/<learner>/g) ?? []).length; return n >= 3 ? { understood: 'So it is something you run yourself.', question: '', kind: 'none', enough: true } : { understood: 'So it is something you run yourself.', question: ['', 'Why would anybody want that?', 'Does it still happen in the dark?'][n], kind: 'missing', enough: false }; }
  /** A scenario in the style that was asked for, built from the ideas in the request. */
  case(user: string) {
    const ideas = [...user.matchAll(/<concept id="(C\d+)">\nIdea: ([^\n]*)/g)].map((m) => ({ id: m[1], text: m[2].split(' ').slice(0, 14).join(' ') })), n = Number(/<number_of_questions>(\d)/.exec(user)![1]), exam = /certificate exam/.test(user), talk = /job interview/.test(user);
    return { title: `A shop in Mysuru ${(user.match(/;/g) ?? []).length}`, role: 'the new systems manager', situation: 'Meera runs a chain of six small shops in Mysuru. The tills must keep working when the connection to the outside world is lost, which happens most weeks in the rainy season. Her team of two people looks after everything, and the owner wants one place to see what every shop is doing. Money is tight this year, so nothing may be bought twice.', facts: ['Six shops, two people to look after them', 'The connection fails most weeks'],
      questions: Array.from({ length: n }, (_, i) => { const c = ideas[i % ideas.length], kind = exam ? (i === 1 ? 'many' : 'one') : talk ? 'open' : i % 2 ? 'open' : 'one', k = kind === 'many' ? 5 : 4;
        return { concept: c.id, kind, question: `${['What should Meera do first', 'Which steps fit here', 'What would you tell the owner', 'What could go wrong in the rainy season', 'How would you begin on Monday'][i]}?`, answer: `${c.text}, which fits here.`, points: [c.text], hint: 'Think about the rain.', options: kind === 'open' ? [] : Array.from({ length: k }, (_, j) => ({ text: `Plan ${'ABCDE'[j]} for the shops`, correct: kind === 'many' ? j < 2 : j === 0, why: `Because of reason ${j}.` })) }; }) };
  }
  options() { return { options: [1, 2, 3, 4].map((n) => ({ text: `Choice ${n}`, correct: n === 2, why: 'w' })) }; }
}
export class FakeVoice extends LocalWhisper { heard = 0; override ready() { return true; } override async transcribe() { this.heard++; return 'You run it on machines that you own and manage it from the cloud.'; } }
/** A stand-in for Microsoft's natural voices: a short soft tone, longer for more words. */
export class FakeSpeaker implements Speaker {
  said: { voice: string; text: string; slower: number }[] = []; down = false;
  async voices() { if (this.down) throw new Error('down'); return tidy([{ ShortName: 'en-IN-NeerjaNeural', FriendlyName: 'Microsoft Neerja Online (Natural) - English (India)', Gender: 'Female', Locale: 'en-IN' }, { ShortName: 'en-IN-PrabhatNeural', FriendlyName: 'Microsoft Prabhat Online (Natural) - English (India)', Gender: 'Male', Locale: 'en-IN' }, { ShortName: 'hi-IN-SwaraNeural', FriendlyName: 'Microsoft Swara Online (Natural) - Hindi (India)', Gender: 'Female', Locale: 'hi-IN' }, { ShortName: 'Old robot voice', Locale: 'en-US' }]); }
  async speak(voice: string, text: string, slower: number) { if (this.down) throw new Error('down'); this.said.push({ voice, text, slower }); const n = 24_000 * (0.4 + Math.min(2, text.length / 60)) | 0, b = Buffer.alloc(44 + n * 2); b.write('RIFF'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24_000, 24); b.writeUInt32LE(48_000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 20) * 6000, 44 + i * 2); return b; }
}
/** A stand-in for the narrator: a short tone. `here` says whether the voice was fetched. */
export class FakeNarrator extends Narrator { here = true; spoke: { voice: string; text: string }[] = []; override best() { return this.here ? 'kokoro-small' : null; } override async say(voice: string, text: string) { if (!this.here) throw new NeedsVoice(); this.spoke.push({ voice, text }); return Buffer.from(await new FakeSpeaker().speak(voice, text, 0)); } override async download() { this.here = true; } override list() { return super.list().map((m) => ({ ...m, state: this.here && m.id === 'kokoro-small' ? 'ready' : 'none' })); } }
export async function world(dir = mkdtempSync(path.join(os.tmpdir(), 'sq-')), ai = new FakeAi(), master = randomBytes(32)) {
  mkdirSync(path.join(dir, 'files'), { recursive: true });
  const db = new Db(path.join(dir, 't.db')), router = new Router(db, master, ai.make); router.sleep = async () => {};
  const study = new Study(db, router), lib = new Library(db, path.join(dir, 'QnA'), path.join(dir, 'files')), jobs = new Jobs(study, lib);
  const voice = new FakeVoice(path.join(dir, 'speech'));
  const speaker = new FakeSpeaker(), narrator = new FakeNarrator(path.join(dir, 'speech')), app = await buildApp({ speaker, narrator, voice, db, router, study, jobs, lib, signIn: new SignIn('/none'), dataDir: dir, webDir: '/none', port: 4780 });
  let cookie = '';
  const call = async (method: string, url: string, body?: any, headers: Record<string, string> = {}) => {
    const r = await app.inject({ method: method as any, url, headers: { host: 'localhost:4780', 'x-suprasuta': '1', cookie, ...headers }, ...(body !== undefined ? { payload: body } : {}) });
    const sc = r.headers['set-cookie']; if (sc) cookie = String(sc).split(';')[0];
    return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
  };
  const drain = async (max = 200) => { for (let i = 0; i < max && await jobs.tick(); i++); };
  const upload = (name: string, data: Buffer, mode = 'cloud') => { const b = 'xx123'; return call('POST', `/api/documents?mode=${mode}`, Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), data, Buffer.from(`\r\n--${b}--\r\n`)]), { 'content-type': `multipart/form-data; boundary=${b}` }); };
  return { speaker, narrator, dir, lib, voice, db, router, study, jobs, app, ai, master, call, drain, upload, setCookie: (c: string) => { cookie = c; }, getCookie: () => cookie, async close() { await jobs.stop(); await app.close(); lib.flush(); db.close(); } };
}
export async function ready(o: { key?: boolean; mode?: string } = {}) {
  const w = await world();
  await w.call('POST', '/api/profiles', { name: 'Asha', password: 'long enough' });
  if (o.key !== false) await w.call('POST', '/api/ai/keys', { provider: 'groq', key: 'gsk_' + 'a'.repeat(30), model: 'm1' });
  const { readFileSync } = await import('node:fs');
  const id = (await w.upload('book.pdf', readFileSync(path.join(import.meta.dirname, 'fixture.pdf')), o.mode)).body.id as string;
  await w.drain();
  return { ...w, id };
}
