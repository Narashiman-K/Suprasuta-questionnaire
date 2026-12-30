// To-do items and habits as calendar entries. A phone's own calendar can ring when this app is closed, which no web page can do by itself.
// Times are written as the clock on the wall, so a repeating entry stays at the same hour all year and in every time zone.
export type Entry = { id: string; title: string; note?: string; due?: string | null; remindAt?: string | null; repeat?: string | null; days?: string | null };
const two = (n: number) => String(n).padStart(2, '0'), DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const wall = (d: Date) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}T${two(d.getHours())}${two(d.getMinutes())}00`, flat = (day: string) => day.replaceAll('-', '');
const next = (day: string) => new Date(Date.parse(day + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);
/** The rule in calendar language. "The 31st" means the last day of a shorter month, as in the app itself. */
export function rule(e: Entry): string | null {
  if (e.days) return e.days === '1111111' ? 'FREQ=DAILY' : `FREQ=WEEKLY;BYDAY=${DAYS.filter((_, i) => e.days![i] === '1').join(',')}`;
  const n = Number((e.due ?? '').slice(8)); if (e.repeat === 'monthly') return n > 28 ? `FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: n - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : 'FREQ=MONTHLY';
  return { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', yearly: 'FREQ=YEARLY' }[e.repeat ?? ''] ?? null;
}
const safe = (t: string) => t.replace(/\\/g, '\\\\').replace(/[;,]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
/** Lines may hold 75 bytes; longer ones go on, one space in, and never cut a letter in half. */
const fold = (l: string) => { const o: string[] = []; let c = '', n = 0; for (const ch of l) { const b = new TextEncoder().encode(ch).length; if (n + b > 74) { o.push(c); c = ' '; n = 1; } c += ch; n += b; } return [...o, c].join('\r\n'); };
export function calendar(list: Entry[], made = new Date()): string {
  const o = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Suprasuta//Questionnaire//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Suprasuta'], stamp = made.toISOString().replace(/[-:]|\.\d+/g, '');
  for (const e of list) {
    if (!e.remindAt && !e.due) continue; o.push('BEGIN:VEVENT', `UID:${e.id}@questionnaire.suprasuta.in`, `DTSTAMP:${stamp}`);
    if (e.remindAt) { const d = new Date(e.remindAt); o.push(`DTSTART:${wall(d)}`, `DTEND:${wall(new Date(+d + 15 * 60_000))}`); } else o.push(`DTSTART;VALUE=DATE:${flat(e.due!)}`, `DTEND;VALUE=DATE:${flat(next(e.due!))}`, 'TRANSP:TRANSPARENT');
    const r = rule(e); if (r) o.push(`RRULE:${r}`); o.push(`SUMMARY:${safe(e.title)}`); if (e.note) o.push(`DESCRIPTION:${safe(e.note.slice(0, 2000))}`);
    o.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${safe(e.title)}`, `TRIGGER:${e.remindAt ? 'PT0M' : 'PT9H'}`, 'END:VALARM', 'END:VEVENT'); // a day without a time rings at nine in the morning
  }
  return [...o, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
/** Addresses that open a new, filled-in entry in Google's or Microsoft's own calendar. Nothing is saved until the person presses Save there. */
export function calendarLinks(e: Entry): { google: string; outlook: string } {
  const d = e.remindAt ? new Date(e.remindAt) : null, to = d && new Date(+d + 15 * 60_000), r = rule(e), local = (x: Date) => wall(x).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3T$4:$5:$6');
  const g = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: d ? `${wall(d)}/${wall(to!)}` : `${flat(e.due!)}/${flat(next(e.due!))}`, details: (e.note ?? '').slice(0, 800), ...(r ? { recur: 'RRULE:' + r } : {}) });
  const m = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: e.title, body: (e.note ?? '').slice(0, 800), startdt: d ? local(d) : e.due!, enddt: to ? local(to) : next(e.due!), ...(d ? {} : { allday: 'true' }) });
  return { google: `https://calendar.google.com/calendar/render?${g}`, outlook: `https://outlook.live.com/calendar/0/deeplink/compose?${m.toString().replaceAll('+', '%20')}` };
}
