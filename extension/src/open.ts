import { kept } from './keep.ts';
const BREAK = 'break.html', SETUP = 'setup.html';
export async function openSetup() { const url = chrome.runtime.getURL(SETUP), [t] = await chrome.tabs.query({ url }).catch(() => []); if (t?.id) { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); } else await chrome.tabs.create({ url }); }
/** One click, and the picture fills the screen. The first time, the page with the safety note comes before it. */
export async function openBreak() {
  if (!(await kept()).agreed) return openSetup();
  const url = chrome.runtime.getURL(BREAK), [there] = await chrome.runtime.getContexts({ contextTypes: ['TAB' as chrome.runtime.ContextType] }).then((c) => c.filter((x) => x.documentUrl?.startsWith(url)));
  if (there) { await chrome.windows.update(there.windowId, { focused: true }); return; }
  await chrome.windows.create({ url: BREAK, type: 'popup', state: 'fullscreen', focused: true });
}
