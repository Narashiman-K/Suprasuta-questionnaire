import { kept } from './keep.ts';
export type Rest = 'gaze' | 'pause' | 'scan' | 'settle';
async function tab(url: string) { const at = chrome.runtime.getURL(url), page = at.split('#')[0], [t] = (await chrome.runtime.getContexts({ contextTypes: ['TAB' as chrome.runtime.ContextType] })).filter((c) => c.documentUrl?.split('#')[0] === page && c.tabId > 0); if (t) { await chrome.tabs.update(t.tabId, { active: true, url: at }); await chrome.windows.update(t.windowId, { focused: true }); } else await chrome.tabs.create({ url: at }); }
export const openSetup = (part = '') => tab(`setup.html${part && '#' + part}`), openPlay = (part: string) => tab(`play.html#${part}`);
/** One click, and the picture or the exercise fills the screen. The first time, the page with the safety note comes before it. */
export async function openBreak(what: Rest = 'gaze') {
  if (!(await kept()).agreed) return openSetup('gaze');
  const page = `break.html${what === 'gaze' ? '' : '?what=' + what}`, url = chrome.runtime.getURL('break.html'), there = (await chrome.runtime.getContexts({ contextTypes: ['TAB' as chrome.runtime.ContextType] })).find((x) => x.documentUrl?.startsWith(url));
  if (there) { await chrome.windows.update(there.windowId, { focused: true }); return; }
  await chrome.windows.create({ url: page, type: 'popup', state: 'fullscreen', focused: true });
}
