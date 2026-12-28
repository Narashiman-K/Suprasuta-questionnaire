// Made by scripts/build-api.mjs from the folder online. Change it there.
import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// server/ai/providers.ts
var list = [
  { id: "groq", label: "Groq (runs Llama and other open models)", api: "openai", baseUrl: "https://api.groq.com/openai/v1", keysUrl: "https://console.groq.com/keys", free: "Free tier with rate limits", model: "openai/gpt-oss-120b" },
  { id: "gemini", label: "Google Gemini", api: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keysUrl: "https://aistudio.google.com/apikey", free: "Free tier on Flash models", freeModel: /flash/i, model: "gemini-flash-lite-latest", note: "On the free tier, Google may use what you send to improve its products. Limits belong to the Google project, so two keys from one project share one allowance." },
  { id: "anthropic", label: "Anthropic Claude", api: "anthropic", baseUrl: "https://api.anthropic.com/v1", keysUrl: "https://console.anthropic.com/settings/keys", free: null },
  { id: "openai", label: "OpenAI (ChatGPT models)", api: "openai", baseUrl: "https://api.openai.com/v1", keysUrl: "https://platform.openai.com/api-keys", free: null },
  { id: "xai", label: "xAI Grok", api: "openai", baseUrl: "https://api.x.ai/v1", keysUrl: "https://console.x.ai", free: null },
  { id: "openrouter", label: "OpenRouter", api: "openai", baseUrl: "https://openrouter.ai/api/v1", keysUrl: "https://openrouter.ai/keys", free: 'Models whose name ends in ":free"', freeModel: /:free$/ },
  { id: "deepseek", label: "DeepSeek", api: "openai", baseUrl: "https://api.deepseek.com/v1", keysUrl: "https://platform.deepseek.com/api_keys", free: null },
  { id: "mistral", label: "Mistral AI", api: "openai", baseUrl: "https://api.mistral.ai/v1", keysUrl: "https://console.mistral.ai/api-keys", free: null },
  { id: "cohere", label: "Cohere", api: "openai", baseUrl: "https://api.cohere.ai/compatibility/v1", keysUrl: "https://dashboard.cohere.com/api-keys", free: null },
  { id: "zai", label: "Z.AI (GLM)", api: "openai", baseUrl: "https://api.z.ai/api/paas/v4", keysUrl: "https://z.ai/manage-apikey/apikey-list", free: null },
  { id: "cloudflare", label: "Cloudflare Workers AI", api: "openai", baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1", keysUrl: "https://dash.cloudflare.com/profile/api-tokens", free: null, needsAccount: true },
  { id: "huggingface", label: "Hugging Face", api: "openai", baseUrl: "https://router.huggingface.co/v1", keysUrl: "https://huggingface.co/settings/tokens", free: null },
  { id: "deepinfra", label: "DeepInfra", api: "openai", baseUrl: "https://api.deepinfra.com/v1/openai", keysUrl: "https://deepinfra.com/dash/api_keys", free: null },
  { id: "nvidia", label: "NVIDIA API Catalogue", api: "openai", baseUrl: "https://integrate.api.nvidia.com/v1", keysUrl: "https://build.nvidia.com/settings/api-keys", free: null },
  { id: "cerebras", label: "Cerebras", api: "openai", baseUrl: "https://api.cerebras.ai/v1", keysUrl: "https://cloud.cerebras.ai", free: null },
  { id: "together", label: "Together AI (Llama hosting)", api: "openai", baseUrl: "https://api.together.xyz/v1", keysUrl: "https://api.together.ai/settings/api-keys", free: null },
  { id: "fireworks", label: "Fireworks AI", api: "openai", baseUrl: "https://api.fireworks.ai/inference/v1", keysUrl: "https://fireworks.ai/account/api-keys", free: null },
  { id: "copilot", label: "Microsoft Copilot", api: "openai", baseUrl: "", keysUrl: "", free: null, unavailable: "Microsoft offers no key for ordinary Copilot accounts. Its preview Chat API needs a paid Microsoft 365 Copilot work licence, so it cannot be connected here." },
  { id: "ollama", label: "Ollama on this computer", api: "openai", baseUrl: "http://127.0.0.1:11434/v1", keysUrl: "https://ollama.com", free: "No key, nothing leaves this computer", local: true }
];
var PROVIDERS = Object.fromEntries(list.map((p) => [p.id, p]));

// online/shared.ts
function own(req, res, methods) {
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  if (!methods.includes(req.method ?? "")) {
    res.statusCode = 405;
    res.end();
    return false;
  }
  const o = req.headers.origin, h = req.headers["x-forwarded-host"] ?? req.headers.host;
  let same = req.headers["sec-fetch-site"] === "same-origin";
  if (o) try {
    same = new URL(o).host === h;
  } catch {
    same = false;
  }
  if (!same) {
    res.statusCode = 403;
    res.end("This address answers only the app.");
  }
  return same;
}
async function body(req, max) {
  const b = req.body;
  if (Buffer.isBuffer(b)) return b;
  if (typeof b === "string") return Buffer.from(b);
  if (b && typeof b === "object") return Buffer.from(JSON.stringify(b));
  const c = [];
  let n = 0;
  for await (const x of req) {
    n += x.length;
    if (n > max) throw new Error("too large");
    c.push(x);
  }
  return Buffer.concat(c);
}
var no = (res, status, error) => {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ error }));
};

// online/relay.ts
var config = { maxDuration: 60, api: { bodyParser: false } };
var KNOWN = Object.values(PROVIDERS).filter((p) => p.baseUrl && !p.local).map((p) => new URL(p.baseUrl.split("{")[0]));
var PASS = ["authorization", "x-api-key", "anthropic-version", "content-type", "accept"];
var allowed = (to) => {
  try {
    const u = new URL(to);
    return u.protocol === "https:" && !u.username && !u.port && KNOWN.some((k) => k.host === u.host && u.pathname.startsWith(k.pathname));
  } catch {
    return false;
  }
};
async function handler(req, res) {
  if (!own(req, res, ["GET", "POST"])) return;
  const to = String(req.headers["x-to"] ?? "");
  if (!allowed(to)) return no(res, 400, "That address is not one of the AI services.");
  const h = {};
  for (const k of PASS) if (typeof req.headers[k] === "string") h[k] = req.headers[k];
  try {
    const d = req.method === "POST" ? await body(req, 4e6) : void 0, r = await fetch(to, { method: req.method, headers: h, body: d, redirect: "manual", signal: AbortSignal.timeout(55e3) });
    if (r.status >= 300 && r.status < 400) return no(res, 502, "The service sent an unexpected answer.");
    res.statusCode = r.status;
    for (const k of ["content-type", "retry-after"]) if (r.headers.get(k)) res.setHeader(k, r.headers.get(k));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    no(res, 504, "The AI service did not answer in time.");
  }
}
export {
  allowed,
  config,
  handler as default
};
