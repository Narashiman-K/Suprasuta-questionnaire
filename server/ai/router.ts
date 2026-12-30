// Chooses which AI answers, and what happens when one cannot.
// Order at a limit: another provider first, then a second key for the same provider. Every attempt list is finite, so nothing retries for ever.
import { Db, newId, now, type Row } from '../db.ts';
import { decryptSecret, encryptSecret, maskKey } from '../secrets.ts';
import { AiError, HttpLLM, type Ask, type LLM } from './llm.ts';
import { PROVIDERS, isFree } from './providers.ts';

export type AiMode = 'cloud' | 'private' | 'builtin';
export type Answer<T> = { value: T; by: string; provider: string; switched: string | null };
export class NoAiError extends Error {
  retryAt: number; none: boolean;
  constructor(message: string, retryAt: number, none = false) { super(message); this.retryAt = retryAt; this.none = none; }
}
type Factory = (provider: string, model: string, key: string | null, base?: string) => LLM;
const HOUR = 3_600_000, PERSON = new Set(['mark', 'second_mark', 'tutor', 'options', 'teach', 'case', 'objectives', 'exam', 'proof']);

export class Router {
  db: Db; #master: Buffer; #make: Factory; #down = new Map<string, number>(); #ollama = { at: 0, models: [] as string[] };
  sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  constructor(db: Db, master: Buffer, make: Factory = (p, m, k, b) => new HttpLLM(p, m, k, b)) { this.db = db; this.#master = master; this.#make = make; }

  setting<T>(profile: string, key: string, fallback: T): T {
    const r = this.db.one('SELECT value FROM settings WHERE profile_id=? AND key=?', profile, key);
    return r ? JSON.parse(r.value) : fallback;
  }
  async ollamaModels(): Promise<string[]> {
    if (process.env.SQ_NO_OLLAMA) return [];
    if (Date.now() - this.#ollama.at > 30_000) {
      const models = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(1500) }).then((r) => r.json() as any).then((d) => (d.models ?? []).map((m: any) => String(m.name))).catch(() => []);
      this.#ollama = { at: Date.now(), models: models.filter((m: string) => !/embed|translate/i.test(m)).sort((a: string, b: string) => Number(b === 'qwen3:8b') - Number(a === 'qwen3:8b')) }; // the one tested for marking goes first
    }
    return this.#ollama.models;
  }
  addKey(profile: string, k: { provider: string; label: string; key: string; model: string; extra?: string; allowPaid: boolean }) {
    const id = newId();
    this.db.insert('api_keys', { id, profile_id: profile, provider: k.provider, label: k.label, blob: encryptSecret(k.key, this.#master, `${profile}:${k.provider}:${id}`), last4: maskKey(k.key), model: k.model, extra: k.extra ?? null, allow_paid: k.allowPaid ? 1 : 0,
      priority: (this.db.one('SELECT max(priority) m FROM api_keys WHERE profile_id=?', profile)?.m ?? 0) + 1, created_at: now() });
    return id;
  }
  baseFor(provider: string, extra: string | null) {
    if (provider === 'cloudflare') return PROVIDERS.cloudflare.baseUrl.replace('{account}', encodeURIComponent(extra ?? ''));
    return undefined;
  }
  /** Locks and opens things with this device's own key, which never leaves it. */
  lockHere(plain: string, name: string) { return encryptSecret(plain, this.#master, name); }
  openHere(blob: string, name: string) { return decryptSecret(blob, this.#master, name); }
  keyOf(r: Row) { return decryptSecret(r.blob, this.#master, `${r.profile_id}:${r.provider}:${r.id}`); }
  // Keys that may be used without asking again: switched on, valid, and either free or explicitly allowed to cost money.
  /** Set by the app: whether an administrator allows cloud AI for this person. Asked here, so that no feature can forget it. */
  cloudFor: (profile: string) => boolean = () => true;
  usable(profile: string, purpose = ''): Row[] {
    if (!this.cloudFor(profile)) return [];
    const rows = this.db.all("SELECT * FROM api_keys WHERE profile_id=? AND enabled=1 AND state<>'invalid' ORDER BY priority", profile).filter((r) => r.allow_paid || isFree(r.provider, r.model));
    if (this.setting(profile, 'prefer', 'free') === 'free') rows.sort((a, b) => Number(isFree(b.provider, b.model)) - Number(isFree(a.provider, a.model)) || a.priority - b.priority);
    // Automatic order also matches the model to the job. In Manana's tests the small Gemini model marked noticeably worse than Groq's,
    // so it drafts in the background, which also keeps Groq's small per-minute allowance free for marking.
    if (purpose && this.setting(profile, 'prefer', 'free') === 'free') {
      const lite = (r: Row) => Number(r.provider === 'gemini' && /lite/.test(r.model)), drafting = purpose === 'questions'; // mapping decides everything that follows, so it also goes to the stronger model
      rows.sort((a, b) => Number(!isFree(a.provider, a.model)) - Number(!isFree(b.provider, b.model)) || (drafting ? lite(b) - lite(a) : lite(a) - lite(b)));
    }
    const seen = new Map<string, number>();
    return rows.map((r) => { const n = seen.get(r.provider) ?? 0; seen.set(r.provider, n + 1); return { r, n }; }).sort((a, b) => a.n - b.n).map((x) => x.r);
  }
  async hasAi(profile: string, mode: AiMode) {
    if (mode === 'builtin') return false;
    if (mode === 'cloud' && this.usable(profile).length) return true;
    return (await this.ollamaModels()).length > 0;
  }
  usedToday(profile: string) { return (this.db.one('SELECT coalesce(sum(input+output),0) n FROM usage WHERE profile_id=? AND provider<>? AND at>=?', profile, 'ollama', now().slice(0, 10))?.n as number) ?? 0; }

  // When a person is waiting for an answer, a short per-minute limit is waited out (up to 65 seconds) rather than giving a weaker mark.
  async ask<T>(profile: string, mode: AiMode, purpose: string, ask: Ask<T>, avoid?: string): Promise<Answer<T>> {
    for (let i = 0; ; i++) {
      try { return await this.#try(profile, mode, purpose, ask, avoid); } catch (e) {
        const wait = e instanceof NoAiError && !e.none ? e.retryAt - Date.now() : Infinity;
        if (i || !PERSON.has(purpose) || wait > 65_000) throw e;
        await this.sleep(Math.max(0, wait) + 500);
      }
    }
  }
  async #try<T>(profile: string, mode: AiMode, purpose: string, ask: Ask<T>, avoid?: string): Promise<Answer<T>> {
    if (mode === 'builtin') throw new NoAiError('This document uses the built-in engine only.', 0, true);
    const problems: string[] = [];
    let retryAt = Infinity, any = false;
    if (mode === 'cloud') {
      const limit = this.setting(profile, 'dailyTokens', 300_000);
      let keys = this.usable(profile, purpose);
      if (avoid) { const other = keys.filter((k) => k.provider !== avoid); keys = other.length ? other : keys; }
      any = keys.length > 0;
      if (any && this.usedToday(profile) >= limit) {
        const t = new Date(); t.setUTCHours(24, 0, 5, 0);
        throw new NoAiError(`Your daily limit of ${limit.toLocaleString('en-GB')} AI tokens is used up. Raise it in Settings or continue tomorrow.`, t.getTime());
      }
      for (const row of keys) {
        const wait = Math.max(row.cooldown_until, this.#down.get(row.provider) ?? 0);
        if (wait > Date.now()) { retryAt = Math.min(retryAt, wait); problems.push(`${PROVIDERS[row.provider].label}: resting until ${new Date(wait).toLocaleTimeString('en-GB')}`); continue; }
        const llm = this.#make(row.provider, row.model, this.keyOf(row), this.baseFor(row.provider, row.extra));
        for (let i = 0; i < 3; i++) {
          try {
            const value = await llm.ask(ask);
            this.#record(profile, llm, purpose);
            if (row.state !== 'ok') this.db.run("UPDATE api_keys SET state='ok', note=NULL WHERE id=?", row.id);
            return { value, by: llm.id, provider: row.provider, switched: problems.length ? problems.join('; ') : null };
          } catch (e) {
            if (!(e instanceof AiError)) throw e;
            if (e.kind === 'rate' && i === 0 && e.retryAfter > 0 && e.retryAfter <= 12) { await this.sleep(e.retryAfter * 1000 + 300); continue; }
            if (e.busy && i < 2) { await this.sleep(2000 + i * 5000); continue; }
            retryAt = Math.min(retryAt, this.#fail(row, e));
            problems.push(`${PROVIDERS[row.provider].label}: ${{ rate: 'rate limit reached', quota: 'free allowance used up', auth: 'key rejected', down: 'not answering', format: 'unusable answer', refused: 'refused the request' }[e.kind]}`);
            break;
          }
        }
        this.#record(profile, llm, purpose);
      }
    }
    // In private mode only the local model may be used. In cloud mode it is the last resort, and it sends nothing anywhere.
    const local = await this.ollamaModels();
    if (local.length && (mode === 'private' || this.setting(profile, 'ollamaFallback', false) || !any)) {
      const want = this.setting(profile, 'ollamaModel', '');
      const llm = this.#make('ollama', local.includes(want) ? want : local[0], null);
      try { const value = await llm.ask(ask); this.#record(profile, llm, purpose); return { value, by: llm.id, provider: 'ollama', switched: problems.join('; ') || null }; }
      catch (e) { if (!(e instanceof AiError)) throw e; problems.push(`Ollama: ${e.message}`); retryAt = Math.min(retryAt, Date.now() + 120_000); any = true; }
    }
    if (!any && !problems.length) throw new NoAiError(mode === 'private' ? 'Ollama is not running on this computer.' : this.cloudFor(profile) ? 'No AI is set up yet.' : 'Cloud AI is switched off by your administrator, and Ollama is not running on this computer.', 0, true);
    throw new NoAiError(`No AI is available just now. ${problems.join('; ')}.`, Number.isFinite(retryAt) ? retryAt : Date.now() + 300_000);
  }
  #record(profile: string, llm: LLM, purpose: string) {
    if (!llm.usage.input && !llm.usage.output) return;
    this.db.insert('usage', { profile_id: profile, provider: llm.provider, model: llm.id, purpose, input: llm.usage.input, output: llm.usage.output, at: now() });
    llm.usage = { input: 0, output: 0 };
  }
  #fail(row: Row, e: AiError): number {
    const until = Date.now() + (e.kind === 'quota' ? Math.max(e.retryAfter * 1000, 6 * HOUR) : e.kind === 'rate' ? (e.retryAfter ? e.retryAfter * 1000 + 1000 : 45_000) : 0);
    if (e.kind === 'auth') { this.db.run("UPDATE api_keys SET state='invalid', note=? WHERE id=?", 'The provider rejected this key.', row.id); return Infinity; }
    if (e.kind === 'down') { this.#down.set(row.provider, Date.now() + 45_000); return Date.now() + 45_000; }
    if (e.kind === 'rate' || e.kind === 'quota') { this.db.run('UPDATE api_keys SET state=?, note=?, cooldown_until=? WHERE id=?', e.kind, e.kind === 'quota' ? 'Allowance used up for now.' : 'Rate limit reached; resting briefly.', until, row.id); return until; }
    this.db.run("UPDATE api_keys SET state='trouble', note=? WHERE id=?", e.message.slice(0, 200), row.id);
    return Date.now() + 120_000;
  }
}
