// Runs only for a moment when something happens: a reminder is due, a button is pressed, or the app's website hands over words.
import { check, SITE } from '../../shared/companion.ts';
import { keep, kept, put, spokenKey } from './keep.ts';
import { openBreak, openSetup } from './open.ts';
import { welcome } from './remind.ts';

const DUE = 'due', LATER = 'later', SHOWN = 'break';
async function plan(fresh: boolean) { const { remind } = await kept(), have = await chrome.alarms.get(DUE); if (!remind.every) { await chrome.alarms.clear(DUE); await chrome.alarms.clear(LATER); return; } if (fresh || have?.periodInMinutes !== remind.every) await chrome.alarms.create(DUE, { delayInMinutes: remind.every, periodInMinutes: remind.every }); }
async function show() { await chrome.notifications.create(SHOWN, { type: 'basic', iconUrl: chrome.runtime.getURL('icon-128.png'), title: 'Time to rest your eyes', message: 'A few quiet minutes, then back to work with a clear mind.', buttons: [{ title: 'Begin' }, { title: 'In 10 minutes' }] }); }
chrome.runtime.onInstalled.addListener((d) => { void plan(false); if (d.reason === 'install') void openSetup(); });
chrome.runtime.onStartup.addListener(() => void plan(true));
chrome.storage.onChanged.addListener((c) => { if (c.last) void plan(true); else if (c.remind) void plan(false); });
chrome.alarms.onAlarm.addListener(async (a) => { const { remind } = await kept(); if (a.name === LATER ? remind.every : a.name === DUE && welcome(remind, new Date().getHours())) await show(); });
chrome.notifications.onClicked.addListener((id) => { void chrome.notifications.clear(id); void openBreak(); });
chrome.notifications.onButtonClicked.addListener((id, n) => { void chrome.notifications.clear(id); if (n === 0) void openBreak(); else void chrome.alarms.create(LATER, { delayInMinutes: 10 }); });

chrome.runtime.onMessageExternal.addListener((m, from, reply) => {
  if (from.origin !== SITE && from.origin !== __TEST_SITE__) return; const x = check(m); if (!x) { reply({ ok: false }); return; }
  void (async () => {
    if (x.type === 'words') { const { prefs } = await kept(), { type: _, ...words } = x, mine = prefs.affirmationLists.filter((l) => !words.affirmationLists.some((y) => y.name.toLowerCase() === l.name.toLowerCase())); await keep({ prefs: { ...prefs, ...words, affirmations: words.affirmations.length ? words.affirmations : prefs.affirmations, wish: words.wish || prefs.wish, affirmationLists: [...words.affirmationLists, ...mine].slice(0, 30) } }); }
    if (x.type === 'voice') await put('spoken', spokenKey(x.voice, x.text), new Blob([Uint8Array.from(atob(x.data), (c) => c.charCodeAt(0))], { type: x.kind }));
    reply({ ok: true, version: chrome.runtime.getManifest().version_name });
  })().catch(() => reply({ ok: false })); return true;
});
