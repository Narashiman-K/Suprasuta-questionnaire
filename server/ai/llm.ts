// One LLM object = one provider, one model, one key. Adapted from Suprasuta-Manana (src/core/llm.ts).
// Retries and failover live in router.ts; this file makes a single, schema-checked request.
import { z } from 'zod';
import { redact } from '../secrets.ts';
import { PROVIDERS } from './providers.ts';

export type Ask<T> = { system: string; user: string; name: string; schema: z.ZodType<T>; maxTokens: number; light?: boolean }; // light = drafting work that needs little reasoning, so it uses fewer tokens
export interface LLM { id: string; provider: string; usage: { input: number; output: number }; ask<T>(o: Ask<T>): Promise<T> }
export type Failure = 'rate' | 'quota' | 'auth' | 'down' | 'format' | 'refused';
export class AiError extends Error {
  kind: Failure; retryAfter: number; busy = false; // busy = the provider says it is overloaded for a moment
  constructor(kind: Failure, message: string, retryAfter = 0) { super(message); this.kind = kind; this.retryAfter = retryAfter; }
}

export function parseJson(text: string): unknown {
  const t = text.replace(/\u2011/g, '-').replace(/<think>[\s\S]*?<\/think>/g, '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  for (const s of [t, t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)]) { try { return JSON.parse(s); } catch { /* try next */ } }
  return undefined;
}
const jsonSchema = (s: z.ZodType) => { const { $schema: _, ...js } = z.toJSONSchema(s) as Record<string, unknown>; return js; };

export function classify(status: number, text: string): Failure {
  if (status === 401 || status === 403 || /api key not valid|invalid api key/i.test(text)) return 'auth';
  if (status === 402 || /insufficient.{0,20}(balance|quota|credit|funds)|payment required/i.test(text)) return 'quota';
  // Per-minute limits clear by themselves; per-day limits do not. Ordinary rate-limit messages also mention "billing" and "upgrade", so those words prove nothing.
  if (status === 429) return /per ?day|daily|\bRPD\b|\bTPD\b/i.test(text) ? 'quota' : 'rate';
  if (status === 0 || status === 408 || status >= 500) return 'down';
  return 'refused';
}
// "try again in 1m12.5s" or "in 7.66s" or "in 450ms"
export function seconds(text: string) { const m = text.match(/(?:try again|retry) in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(m?s))?/i); return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) / (m[4] === 'ms' ? 1000 : 1) : 0; }
export async function http(url: string, headers: Record<string, string>, body: unknown, key: string | null, ms: number): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(ms), redirect: 'error' });
    if (res.ok) return await res.json();
  } catch (e) { if ((e as Error).name === 'NeedsRelay') throw new AiError('refused', (e as Error).message); throw new AiError('down', redact(`${new URL(url).host} did not answer (${(e as Error).name === 'TimeoutError' ? 'timed out' : 'network problem'}).`, [key])); }
  const text = (await res.text().catch(() => '')).slice(0, 4000);
  const after = Number(res.headers.get('retry-after')) || seconds(text) || Number(text.match(/"retryDelay":\s*"([\d.]+)s"/)?.[1]) || 0;
  const err = new AiError(classify(res.status, text), redact(`${new URL(url).host} returned ${res.status}: ${text.slice(0, 300)}`, [key]), after);
  err.busy = res.status === 503 || res.status === 529;
  throw err;
}

export class HttpLLM implements LLM {
  id: string; provider: string; usage = { input: 0, output: 0 };
  #key: string | null; #model: string; #base: string; #style: 'tool' | 'json' = 'tool'; #plainTokens = true; #temperature = true;
  constructor(provider: string, model: string, key: string | null, base?: string) {
    this.provider = provider; this.#model = model; this.#key = key; this.#base = base ?? PROVIDERS[provider].baseUrl; this.id = `${provider}:${model}`;
    if (provider === 'ollama') this.#style = 'json';
  }
  async ask<T>(o: Ask<T>): Promise<T> {
    let user = o.user, last = '';
    for (let i = 0; i < 2; i++) {
      const r = o.schema.safeParse(PROVIDERS[this.provider]?.api === 'anthropic' ? await this.#anthropic(o, user) : await this.#openai(o, user));
      if (r.success) return r.data;
      last = r.error.message.slice(0, 300);
      user = `${o.user}\n\nYour previous answer did not match the required format: ${last}\nReturn a corrected answer.`;
    }
    throw new AiError('format', `${this.id} did not return a usable answer: ${last.slice(0, 160)}`);
  }
  async #anthropic(o: Ask<any>, user: string) {
    const d = await http(`${this.#base}/messages`, { 'x-api-key': this.#key!, 'anthropic-version': '2023-06-01' }, { model: this.#model, max_tokens: o.maxTokens, system: o.system, messages: [{ role: 'user', content: user }],
      tools: [{ name: o.name, description: 'Return the result.', input_schema: jsonSchema(o.schema) }], tool_choice: { type: 'tool', name: o.name } }, this.#key, 120_000);
    this.#count(d.usage?.input_tokens, d.usage?.output_tokens);
    return d.content?.find((b: any) => b.type === 'tool_use')?.input;
  }
  async #openai(o: Ask<any>, user: string): Promise<unknown> {
    const params = jsonSchema(o.schema);
    for (let i = 0; i < 4; i++) {
      const json = this.#style === 'json';
      const body: Record<string, unknown> = {
        model: this.#model, [this.#plainTokens ? 'max_tokens' : 'max_completion_tokens']: o.maxTokens, ...(this.#temperature ? { temperature: 0 } : {}),
        messages: [{ role: 'system', content: json ? `${o.system}\n\nReply with one JSON object only, matching this JSON Schema:\n${JSON.stringify(params)}` : o.system }, { role: 'user', content: user }],
        ...(json ? { response_format: this.provider === 'ollama' ? { type: 'json_schema', json_schema: { name: o.name, schema: params } } : { type: 'json_object' } }
          : { tools: [{ type: 'function', function: { name: o.name, description: 'Return the result.', parameters: params } }], tool_choice: { type: 'function', function: { name: o.name } } }),
      };
      if (this.provider === 'ollama') body.reasoning_effort = 'none';
      else if (o.light && /gpt-oss/.test(this.#model)) body.reasoning_effort = 'low';
      try {
        const d = await http(`${this.#base}/chat/completions`, this.#key ? { authorization: `Bearer ${this.#key}` } : {}, body, this.#key, this.provider === 'ollama' ? 900_000 : 120_000);
        this.#count(d.usage?.prompt_tokens, d.usage?.completion_tokens);
        const m = d.choices?.[0]?.message, args = m?.tool_calls?.[0]?.function?.arguments;
        return typeof args === 'string' ? parseJson(args) : args ?? parseJson(String(m?.content ?? ''));
      } catch (e) {
        // Some models refuse one parameter; adapt and ask once more.
        if (!(e instanceof AiError) || e.kind !== 'refused') throw e;
        if (/max_tokens/.test(e.message) && this.#plainTokens) this.#plainTokens = false;
        else if (/temperature/.test(e.message) && this.#temperature) this.#temperature = false;
        else if (this.#style === 'tool') this.#style = 'json';
        else throw e;
      }
    }
    throw new AiError('refused', `${this.id} refused the request.`);
  }
  #count(i = 0, out = 0) { this.usage.input += i; this.usage.output += out; }
}
export async function listModels(provider: string, key: string | null, base?: string): Promise<string[]> {
  const p = PROVIDERS[provider];
  let url = `${base ?? p.baseUrl}/models`;
  if (provider === 'cloudflare') url = `${(base ?? p.baseUrl).replace(/\/v1$/, '')}/models/search?per_page=100&task=Text%20Generation`;
  const d = await http(url, p.api === 'anthropic' ? { 'x-api-key': key!, 'anthropic-version': '2023-06-01' } : key ? { authorization: `Bearer ${key}` } : {}, undefined, key, 20_000);
  const items: any[] = Array.isArray(d) ? d : d.data ?? d.result ?? d.models ?? [];
  return items.map((m) => String((provider === 'cloudflare' ? m.name : m.id ?? m.name) ?? '').replace(/^models\//, '')).filter((m) => m && !/whisper|tts|embed|guard|image|veo|imagen|rerank|moderation|audio|orpheus/i.test(m)).sort();
}
