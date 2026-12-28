// Provider registry, extended from Suprasuta-Manana (15 providers) with Z.AI, Cloudflare, Hugging Face and a custom endpoint.
// `model` is set only where one was tested; otherwise the person picks from the provider's own live list.
export type ProviderInfo = {
  id: string; label: string; api: 'anthropic' | 'openai'; baseUrl: string; keysUrl: string;
  free: string | null; // what is free, or null when use normally costs money
  freeModel?: RegExp; // when only some models are free
  model?: string; note?: string; needsAccount?: boolean; unavailable?: string; local?: boolean;
};
const list: ProviderInfo[] = [
  { id: 'groq', label: 'Groq (runs Llama and other open models)', api: 'openai', baseUrl: 'https://api.groq.com/openai/v1', keysUrl: 'https://console.groq.com/keys', free: 'Free tier with rate limits', model: 'openai/gpt-oss-120b' },
  { id: 'gemini', label: 'Google Gemini', api: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keysUrl: 'https://aistudio.google.com/apikey', free: 'Free tier on Flash models', freeModel: /flash/i, model: 'gemini-flash-lite-latest', note: 'On the free tier, Google may use what you send to improve its products. Limits belong to the Google project, so two keys from one project share one allowance.' },
  { id: 'anthropic', label: 'Anthropic Claude', api: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', keysUrl: 'https://console.anthropic.com/settings/keys', free: null },
  { id: 'openai', label: 'OpenAI (ChatGPT models)', api: 'openai', baseUrl: 'https://api.openai.com/v1', keysUrl: 'https://platform.openai.com/api-keys', free: null },
  { id: 'xai', label: 'xAI Grok', api: 'openai', baseUrl: 'https://api.x.ai/v1', keysUrl: 'https://console.x.ai', free: null },
  { id: 'openrouter', label: 'OpenRouter', api: 'openai', baseUrl: 'https://openrouter.ai/api/v1', keysUrl: 'https://openrouter.ai/keys', free: 'Models whose name ends in ":free"', freeModel: /:free$/ },
  { id: 'deepseek', label: 'DeepSeek', api: 'openai', baseUrl: 'https://api.deepseek.com/v1', keysUrl: 'https://platform.deepseek.com/api_keys', free: null },
  { id: 'mistral', label: 'Mistral AI', api: 'openai', baseUrl: 'https://api.mistral.ai/v1', keysUrl: 'https://console.mistral.ai/api-keys', free: null },
  { id: 'cohere', label: 'Cohere', api: 'openai', baseUrl: 'https://api.cohere.ai/compatibility/v1', keysUrl: 'https://dashboard.cohere.com/api-keys', free: null },
  { id: 'zai', label: 'Z.AI (GLM)', api: 'openai', baseUrl: 'https://api.z.ai/api/paas/v4', keysUrl: 'https://z.ai/manage-apikey/apikey-list', free: null },
  { id: 'cloudflare', label: 'Cloudflare Workers AI', api: 'openai', baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1', keysUrl: 'https://dash.cloudflare.com/profile/api-tokens', free: null, needsAccount: true },
  { id: 'huggingface', label: 'Hugging Face', api: 'openai', baseUrl: 'https://router.huggingface.co/v1', keysUrl: 'https://huggingface.co/settings/tokens', free: null },
  { id: 'deepinfra', label: 'DeepInfra', api: 'openai', baseUrl: 'https://api.deepinfra.com/v1/openai', keysUrl: 'https://deepinfra.com/dash/api_keys', free: null },
  { id: 'nvidia', label: 'NVIDIA API Catalogue', api: 'openai', baseUrl: 'https://integrate.api.nvidia.com/v1', keysUrl: 'https://build.nvidia.com/settings/api-keys', free: null },
  { id: 'cerebras', label: 'Cerebras', api: 'openai', baseUrl: 'https://api.cerebras.ai/v1', keysUrl: 'https://cloud.cerebras.ai', free: null },
  { id: 'together', label: 'Together AI (Llama hosting)', api: 'openai', baseUrl: 'https://api.together.xyz/v1', keysUrl: 'https://api.together.ai/settings/api-keys', free: null },
  { id: 'fireworks', label: 'Fireworks AI', api: 'openai', baseUrl: 'https://api.fireworks.ai/inference/v1', keysUrl: 'https://fireworks.ai/account/api-keys', free: null },
  { id: 'copilot', label: 'Microsoft Copilot', api: 'openai', baseUrl: '', keysUrl: '', free: null, unavailable: 'Microsoft offers no key for ordinary Copilot accounts. Its preview Chat API needs a paid Microsoft 365 Copilot work licence, so it cannot be connected here.' },
  { id: 'ollama', label: 'Ollama on this computer', api: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', keysUrl: 'https://ollama.com', free: 'No key, nothing leaves this computer', local: true },
];
export const PROVIDERS: Record<string, ProviderInfo> = Object.fromEntries(list.map((p) => [p.id, p]));
export const isFree = (provider: string, model: string) => { const p = PROVIDERS[provider]; return !!p?.free && (!p.freeModel || p.freeModel.test(model)); };
