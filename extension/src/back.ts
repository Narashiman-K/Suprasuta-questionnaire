// Runs only for a moment when something happens: a reminder or the timer is due, or a button is pressed.
import { NAME } from '../about.ts';
import { keep, kept } from './keep.ts';
import { begin, left, running, shut } from './focus.ts';
import { openBreak, openSetup } from './open.ts';
import { welcome } from './remind.ts';

const DUE = 'due', LATER = 'later', SHOWN = 'break', EYES = 'eyes', END = 'focus-end', TICK = 'tick', PASS = 'pass', icon = chrome.runtime.getURL('icon-128.png');
const again = async (name: string, minutes: number, fresh = false) => { const have = await chrome.alarms.get(name); if (!minutes) await chrome.alarms.clear(name); else if (fresh || have?.periodInMinutes !== minutes) await chrome.alarms.create(name, { delayInMinutes: minutes, periodInMinutes: minutes }); };
async function plan(fresh: boolean) { const { remind } = await kept(); if (!remind.every) await chrome.alarms.clear(LATER); await again(DUE, remind.every, fresh); await again(EYES, remind.eyes); }
const note = (id: string, title: string, message: string, more: Partial<chrome.notifications.NotificationOptions> = {}) => chrome.notifications.create(id, { type: 'basic', iconUrl: icon, title, message, ...more } as chrome.notifications.NotificationCreateOptions);
const show = () => note(SHOWN, 'Time to rest your eyes', 'A few quiet minutes, then back to work with a clear mind.', { buttons: [{ title: 'Begin' }, { title: 'In 10 minutes' }] });
async function rest() { await note(EYES, 'Look far away for 20 seconds', 'Out of a window, or across the room. Blink a few times.', { silent: true }); await new Promise((r) => setTimeout(r, 20_000)); if (EYES in (await chrome.notifications.getAll() as object)) await note(EYES, 'That is 20 seconds', 'Thank you. Carry on.', { silent: true }); }

/** The small number on the button: minutes left while the timer runs. */
async function badge() { const k = await kept(), on = running(k), n = on ? Math.ceil((k.focus!.end - Date.now()) / 60_000) : 0; await chrome.action.setBadgeText({ text: n ? String(n) : '' }); await chrome.action.setBadgeBackgroundColor({ color: '#0f7a4f' }); await chrome.action.setBadgeTextColor({ color: '#ffffff' }); await chrome.action.setTitle({ title: on ? `Focus: ${left(k.focus!.end - Date.now())} left` : NAME }); }
async function timer() { const k = await kept(); if (k.focus && !running(k)) return finish(); if (k.focus) { await chrome.alarms.create(END, { when: k.focus.end }); await again(TICK, 1); } else { await chrome.alarms.clear(END); await chrome.alarms.clear(TICK); } if (k.pass && k.pass.until > Date.now()) await chrome.alarms.create(PASS, { when: k.pass.until }); await shut(); await badge(); }
/** The time is up. Said once, even when the computer was asleep at that moment. */
const finish = () => navigator.locks.request('finish', async () => { const k = await kept(); if (!k.focus || running(k)) return; const { minutes, end } = k.focus, slept = Date.now() - end > 5 * 60_000; await keep({ focus: null, pass: null, done: [...k.done, { at: end, minutes }].slice(-200) }); await note('focus', `${minutes} minutes of focus are done`, slept ? 'The time ran out while this computer was resting.' : 'Well done. Give your eyes and your mind a moment before the next thing.', { buttons: [{ title: 'Gaze break' }, { title: 'Another round' }] }); await shut(); await badge(); });

/** An earlier version could be connected to an app. What belonged to that is removed. */
const tidy = async () => { await chrome.storage.local.remove(['link', 'news', 'newsAt', 'mode']); await chrome.alarms.clear('link'); }; void tidy();
chrome.runtime.onInstalled.addListener((d) => { void plan(false); void timer(); if (d.reason === 'install') void openSetup(); });
chrome.runtime.onStartup.addListener(() => { void plan(true); void timer(); });
chrome.storage.onChanged.addListener((c) => { if (c.last) void plan(true); else if (c.remind) void plan(false); if (c.focus || c.block || c.pass) void timer(); });
chrome.permissions.onRemoved.addListener(() => void timer());
chrome.alarms.onAlarm.addListener(async (a) => {
  const k = await kept(), busy = running(k), good = welcome(k.remind, new Date().getHours()); // during the timer, nothing else asks for attention
  if (a.name === END || a.name === TICK || a.name === PASS) return timer();
  if (busy) return; if (a.name === EYES && good) return rest(); if (a.name === LATER ? k.remind.every : a.name === DUE && good) await show();
});
chrome.notifications.onClicked.addListener((id) => { void chrome.notifications.clear(id); if (id === SHOWN || id === 'focus') void openBreak(); });
chrome.notifications.onButtonClicked.addListener((id, n) => { void chrome.notifications.clear(id); if (id === 'focus') { if (n === 0) void openBreak(); else void kept().then((k) => begin(k.done.at(-1)?.minutes ?? 25)); return; } if (n === 0) void openBreak(); else void chrome.alarms.create(LATER, { delayInMinutes: 10 }); });
