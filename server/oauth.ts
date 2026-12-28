// Google and Microsoft sign-in (authorisation code + PKCE) received on this computer's own localhost.
// It asks only who you are (openid, email, profile). No Drive or OneDrive access, and no token is kept afterwards.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

export type SignInProvider = 'google' | 'microsoft';
type Endpoints = Record<SignInProvider, { auth: string; token: string }>;
export const ENDPOINTS: Endpoints = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token' },
  microsoft: { auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token' },
};
const SCOPE = 'openid email profile';
type Client = { clientId?: string; clientSecret?: string };
type Pending = { provider: SignInProvider; verifier: string; nonce: string; redirect: string; browser: string; linkTo: string | null; at: number };

export class SignIn {
  #cfg: Partial<Record<SignInProvider, Client>> = {};
  #pending = new Map<string, Pending>();
  #ep: Endpoints;
  constructor(configFile: string, endpoints: Endpoints = ENDPOINTS) {
    this.#ep = endpoints;
    if (existsSync(configFile)) this.#cfg = JSON.parse(readFileSync(configFile, 'utf8'));
  }
  available(p: SignInProvider) { return !!this.#cfg[p]?.clientId; }
  // Google accepts any path on a loopback address; Microsoft must match the registered "http://localhost" exactly, so it returns to "/".
  start(provider: SignInProvider, port: number, browser: string, linkTo: string | null) {
    const c = this.#cfg[provider];
    if (!c?.clientId) throw new Error('This sign-in method is not set up.');
    for (const [k, v] of this.#pending) if (Date.now() - v.at > 600_000) this.#pending.delete(k);
    const verifier = randomBytes(48).toString('base64url'), state = randomBytes(24).toString('base64url'), nonce = randomBytes(24).toString('base64url');
    const redirect = provider === 'microsoft' ? `http://localhost:${port}/` : `http://localhost:${port}/oauth/callback`;
    this.#pending.set(state, { provider, verifier, nonce, redirect, browser, linkTo, at: Date.now() });
    const q = new URLSearchParams({ client_id: c.clientId, response_type: 'code', redirect_uri: redirect, scope: SCOPE, state, nonce, prompt: 'select_account',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
    return `${this.#ep[provider].auth}?${q}`;
  }
  /** In the Windows app the browser returns without the app's cookie. Only a sign-in this app started is passed on to its window, which has it. */
  waiting(state: unknown) { return typeof state === 'string' && this.#pending.has(state); }
  // `browser` must match the cookie of the browser that started the sign-in, so nobody can feed in a sign-in of their own.
  async finish(state: string, code: string, browser: string) {
    const p = this.#pending.get(state);
    this.#pending.delete(state);
    if (!p || p.browser !== browser || Date.now() - p.at > 600_000) throw new Error('This sign-in has expired. Please start again.');
    const c = this.#cfg[p.provider]!;
    const body = new URLSearchParams({ client_id: c.clientId!, grant_type: 'authorization_code', code, redirect_uri: p.redirect, code_verifier: p.verifier });
    if (p.provider === 'google' && c.clientSecret) body.set('client_secret', c.clientSecret);
    const r = await fetch(this.#ep[p.provider].token, { method: 'POST', body, signal: AbortSignal.timeout(30_000) });
    const j = (await r.json().catch(() => ({}))) as { id_token?: string };
    if (!r.ok || !j.id_token) throw new Error('The sign-in was not accepted. Please try again.');
    const claims = JSON.parse(Buffer.from(j.id_token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return { ...checkClaims(p.provider, claims, c.clientId!, p.nonce), provider: p.provider, linkTo: p.linkTo };
  }
}

// The token arrives directly from the provider over HTTPS, so its claims are checked rather than its signature (OpenID Connect Core 3.1.3.7).
export function checkClaims(provider: SignInProvider, c: any, clientId: string, nonce: string, nowSec = Date.now() / 1000) {
  const bad = (m: string): never => { throw new Error(`Sign-in rejected: ${m}.`); };
  if (c?.aud !== clientId) bad('it was issued for another app');
  if (!(Number(c.exp) > nowSec - 60)) bad('it has expired');
  if (c.nonce !== nonce) bad('it does not belong to this request');
  if (provider === 'google') { if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss)) bad('unknown issuer'); }
  else if (!/^[0-9a-f-]{36}$/i.test(c.tid ?? '') || c.iss !== `https://login.microsoftonline.com/${c.tid}/v2.0`) bad('unknown issuer');
  // The account is identified by its permanent subject ID, never by email address, which can be reused or unverified.
  const subject = provider === 'google' ? c.sub : `${c.tid}:${c.sub}`;
  if (!c.sub) bad('no account ID');
  const email = String(c.email ?? c.preferred_username ?? '').slice(0, 200);
  return { subject: String(subject), email, name: String(c.name ?? email.split('@')[0] ?? 'Learner').slice(0, 60) || 'Learner' };
}
