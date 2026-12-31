// The focus timer, and the sites that stay closed while it runs.
import { SITE } from '../../shared/companion.ts';
import { keep, kept, type Kept } from './keep.ts';
export const TIMES = [10, 15, 25, 45], PASS = 5;
export const begin = (minutes: number) => { const start = Date.now(); return keep({ focus: { start, end: start + minutes * 60_000, minutes }, pass: null }); };
export const stop = () => keep({ focus: null, pass: null });
export async function more(minutes = 5) { const { focus } = await kept(); if (focus) await keep({ focus: { ...focus, end: focus.end + minutes * 60_000, minutes: focus.minutes + minutes } }); }
export const running = (k: Pick<Kept, 'focus'>, now = Date.now()) => !!k.focus && now < k.focus.end;
export const left = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** Finished timers of today, in minutes. */
export const today = (d: Kept['done'], now = new Date()) => d.filter((x) => new Date(x.at).toDateString() === now.toDateString());

const OWN = [new URL(SITE).hostname, 'suprasuta.in'];
/** "https://www.YouTube.com/feed" becomes "youtube.com". Null when it is not a website, or is our own. */
export function siteOf(s: string): string | null { try { const h = new URL(/^\w+:\/\//.test(s.trim()) ? s.trim() : 'https://' + s.trim()).hostname.toLowerCase().replace(/^www\./, ''); return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/.test(h) && !OWN.includes(h) ? h : null; } catch { return null; } }
export const pattern = (site: string) => `*://*.${site}/*`;
export const closed = (k: Pick<Kept, 'focus' | 'block' | 'pass'>, now = Date.now()) => (running(k, now) && k.block.on ? k.block.sites.filter((s) => !(k.pass && k.pass.site === s && k.pass.until > now)) : []);
const page = (site: string) => `/blocked.html?site=${encodeURIComponent(site)}`;
/** Makes the browser agree with the timer: closes the listed sites, or opens them again. Safe to run at any moment. */
export const shut = () => navigator.locks.request('sites', async () => {
  const k = await kept(), may: string[] = []; for (const s of closed(k)) if (await chrome.permissions.contains({ origins: [pattern(s)] })) may.push(s);
  const now = await chrome.declarativeNetRequest.getSessionRules(); await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: now.map((r) => r.id), addRules: may.map((s, i) => ({ id: i + 1, action: { type: 'redirect' as chrome.declarativeNetRequest.RuleActionType, redirect: { extensionPath: page(s) } }, condition: { requestDomains: [s], resourceTypes: ['main_frame' as chrome.declarativeNetRequest.ResourceType] } })) });
  for (const s of may) for (const t of await chrome.tabs.query({ url: pattern(s) })) if (t.id && t.url) await chrome.tabs.update(t.id, { url: chrome.runtime.getURL(page(s)) + '#' + encodeURIComponent(t.url) }).catch(() => {});
});
