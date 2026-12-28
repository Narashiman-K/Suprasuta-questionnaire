// Signing in to OneDrive or Google Drive, by going to Microsoft's or Google's own page and coming back. This app never sees the password.
import { lock, throwAway, unlock } from './vault.ts';
export type Cloud = 'onedrive' | 'google';
export type Ticket = { cloud: Cloud; access: string; until: number; refresh?: string; who?: string };
export class SignInNeeded extends Error { cloud: Cloud; constructor(c: Cloud) { super(`Please sign in to ${NAMES[c]} again. Your work is safe on this device and will be sent as soon as you do.`); this.cloud = c; } }
export const NAMES = { onedrive: 'OneDrive', google: 'Google Drive' };
const MS = 'https://login.microsoftonline.com/common/oauth2/v2.0', GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth';
export const ID: Record<Cloud, string> = { onedrive: import.meta.env.VITE_MICROSOFT_CLIENT_ID ?? '', google: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '' };
export const SCOPE: Record<Cloud, string> = { onedrive: 'openid profile offline_access Files.ReadWrite', google: `openid email ${import.meta.env.VITE_GOOGLE_SCOPE || 'https://www.googleapis.com/auth/drive.file'}` };
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''), rnd = (n: number) => b64(crypto.getRandomValues(new Uint8Array(n)));
type Trip = { cloud: Cloud; state: string; verifier: string; quiet: boolean; hash: string; at: number };

/** Leaves the page. `quiet` asks for a new ticket without showing anything; it works while the person is still signed in with Microsoft or Google. */
export async function leave(cloud: Cloud, quiet = false) {
  const t: Trip = { cloud, state: rnd(24), verifier: rnd(48), quiet, hash: quiet ? location.hash : '', at: Date.now() }, who = (await unlock<Ticket>('ticket'))?.who; await lock('trip', t);
  const q = new URLSearchParams({ client_id: ID[cloud], redirect_uri: location.origin + '/', scope: SCOPE[cloud], state: t.state, prompt: quiet ? 'none' : 'select_account' }); if (quiet && who) q.set('login_hint', who);
  if (cloud === 'onedrive') { q.set('response_type', 'code'); q.set('response_mode', 'query'); q.set('code_challenge_method', 'S256'); q.set('code_challenge', b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t.verifier))))); } else { q.set('response_type', 'token'); q.set('include_granted_scopes', 'true'); }
  location.assign(`${cloud === 'onedrive' ? MS + '/authorize' : GOOGLE}?${q}`); await new Promise(() => {});
}
/** On coming back. Returns what happened, or null when this was an ordinary opening of the page. */
export async function back(): Promise<{ ok: boolean; quiet: boolean; cloud: Cloud; why?: string } | null> {
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1)), p = q.has('state') ? q : h.has('state') ? h : null; if (!p) return null;
  const t = await unlock<Trip>('trip'); await throwAway('trip'); history.replaceState(null, '', '/' + (t?.hash ?? '')); if (!t || t.state !== p.get('state') || Date.now() - t.at > 900_000) return null;
  const no = (why: string) => ({ ok: false, quiet: t.quiet, cloud: t.cloud, why }); if (p.has('error')) return no(p.get('error') === 'access_denied' ? 'You did not allow access, so nothing was connected.' : (p.get('error_description') ?? p.get('error')!).slice(0, 300));
  if (t.cloud === 'google') { const a = p.get('access_token'); if (!a) return no('Google sent no permission back.'); if (!(p.get('scope') ?? '').includes('/auth/drive')) return no('Google Drive was not ticked on Google’s page, so nothing was connected. Please try again and allow it.'); await lock('ticket', { cloud: 'google', access: a, until: Date.now() + (Number(p.get('expires_in')) - 120) * 1000, who: await email(a) } satisfies Ticket); return { ok: true, quiet: t.quiet, cloud: 'google' }; }
  try { await microsoft({ grant_type: 'authorization_code', code: p.get('code') ?? '', code_verifier: t.verifier, redirect_uri: location.origin + '/' }); return { ok: true, quiet: t.quiet, cloud: 'onedrive' }; } catch (e) { return no((e as Error).message); }
}
const email = (a: string) => fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${a}` } }).then((r) => r.json()).then((j) => j.email as string).catch(() => undefined);
async function microsoft(more: Record<string, string>): Promise<Ticket> {
  const r = await fetch(MS + '/token', { method: 'POST', body: new URLSearchParams({ client_id: ID.onedrive, scope: SCOPE.onedrive, ...more }) }), j = await r.json(); if (!r.ok) throw Object.assign(new Error(String(j.error_description ?? 'Microsoft did not accept this sign-in.').split(/\r?\n/)[0].slice(0, 300)), { refused: true });
  let who: string | undefined; try { who = JSON.parse(atob(j.id_token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).preferred_username; } catch { /* only used as a hint */ }
  const t: Ticket = { cloud: 'onedrive', access: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000, refresh: j.refresh_token ?? more.refresh_token, who: who ?? (await unlock<Ticket>('ticket'))?.who }; await lock('ticket', t); return t;
}
let now: Promise<Ticket> | null = null;
/** A ticket that still works. Microsoft renews it here without a page; Google only by going there. */
export async function ticket(cloud: Cloud, fresh = false): Promise<string> {
  const t = await unlock<Ticket>('ticket'); if (t?.cloud !== cloud) throw new SignInNeeded(cloud); if (!fresh && t.until > Date.now()) return t.access; if (!t.refresh) throw new SignInNeeded(cloud);
  try { return (await (now ??= microsoft({ grant_type: 'refresh_token', refresh_token: t.refresh }).finally(() => { now = null; }))).access; } catch (e) { if ((e as any).refused) throw new SignInNeeded(cloud); throw new Error('OneDrive cannot be reached just now. Your work is safe on this device.'); }
}
export const signOut = () => throwAway('ticket');
export const connected = async () => { const t = await unlock<Ticket>('ticket'); return t ? { cloud: t.cloud, who: t.who } : null; };
