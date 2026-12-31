// What the app and its browser extension agree on. The website can hand the affirmations over; nothing goes the other way.
/** The extension's address. The stores give it another one when it is published; add that here, or the website cannot find it. */
export const EXTENSIONS = ['egapgmnllfoceccjbalcppaindidalnf'];
/** Public half of a key that was thrown away. It only keeps the address above the same while the extension is loaded from a folder. */
export const FOLDER_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAyYGDHWgv7VLJ38EscoUx3sYTJicoYeOrnkpvYfGUhWxof7aVtwwLcr5UbKrVD7FSwobF8eUovjuwxXCVTbWeyL8pKRiOvpHUAWN6qLPtyYyTFjtQgTBdvQ9RevIcSz5QZG7ZV7YjAnb+TkQsxGyD9PQWUHBsBIZcIOA6thQXwdzdvJ3H0uYGkG6nyHLGB6Ap1U+wsaQEDhq0j2cGFuTwy/4Rv4u3FTSyQgeBMAX8zP5T0Dh6AWWxflV20y49HY3GOOXVhh02w7NJyK3JhMCZLSxbKCi0dFX6qa8lXTZ7AmUmceiew1IzpSDtW60RZCmMv/96mbr7/LtSex4eXmTXjQIDAQAB';
export const SITE = 'https://questionnaire.suprasuta.in';
export type Words = { type: 'words'; affirmations: string[]; affirmationLists: { name: string; lines: string[] }[]; wish: string; guideVoice: string; whisperVoice: string };
export type Voice = { type: 'voice'; voice: string; text: string; kind: string; data: string };
export type Handed = { type: 'hello' } | Words | Voice;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max, lines = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 30 && v.every((x) => text(x, 200)), name = (v: unknown) => typeof v === 'string' && v.length <= 200;
/** Takes nothing on trust, although only the app's own website can send anything here. */
export function check(m: any): Handed | null {
  if (!m || typeof m !== 'object') return null; if (m.type === 'hello') return { type: 'hello' };
  if (m.type === 'words') { if (!lines(m.affirmations) || !Array.isArray(m.affirmationLists) || m.affirmationLists.length > 30 || !m.affirmationLists.every((l: any) => l && text(l.name, 60) && lines(l.lines) && l.lines.length) || typeof m.wish !== 'string' || m.wish.length > 200 || !name(m.guideVoice) || !name(m.whisperVoice)) return null; return { type: 'words', affirmations: m.affirmations, affirmationLists: m.affirmationLists.map((l: any) => ({ name: l.name, lines: l.lines })), wish: m.wish, guideVoice: m.guideVoice, whisperVoice: m.whisperVoice }; }
  if (m.type === 'voice') { if (!/^[ab][fm]_[a-z]+$/.test(m.voice) || !text(m.text, 200) || !/^audio\/[a-z0-9.+-]+$/.test(m.kind) || typeof m.data !== 'string' || m.data.length > 8e6 || !/^[A-Za-z0-9+/]+=*$/.test(m.data)) return null; return { type: 'voice', voice: m.voice, text: m.text, kind: m.kind, data: m.data }; }
  return null;
}
