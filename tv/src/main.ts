// Suprasuta Gaze for LG TVs: one picture, a clock, soft sound and the person's own sentences. Made for the Magic Remote: point and press, or use the arrows. Nothing here needs the other apps.
import qr from 'qrcode-generator';
import { painter, SCENES, type SceneId } from '../../web/src/scenes.ts';
import { GROUPS, GUIDE, LINES, VOICES, type GuideId } from './bank.ts';
import { filmOf, part, playFilm, type Film } from './film.ts';
import { dropSpoken, getSpoken, MAX_OWN, putSpoken, ROUNDS, save, state, TIMES } from './keep.ts';
import { keysOf, LIFE, MAX_TEXT, newCode, open, pretty, seal, spread, type Parcel } from './link.ts';
import { loopOf, loopPainter, breathAt } from './loops.ts';
import { pattern } from './rings.ts';
import { bell, duck, level, levelNow, notes, ownVoice, play, record, sayOwn, sound, type Hand, type Music, type Playing } from './sound.ts';
declare const __VERSION__: string, __SITE__: string, __SOUNDS__: string[], __FILMS__: { [id: string]: unknown };
const KEY = { left: 37, up: 38, right: 39, down: 40, back: 461 }, SHRINK = 8, REST = 7, W = 1920, H = 1080, fast = Number((/[?&]speed=(\d+)/.exec(location.search) || [])[1] || 1); // `speed` is only for the tests: a minute passes in a second
type Kid = Node | string | null | false | undefined;
function h(tag: string, o: { [k: string]: any } = {}, ...kids: Kid[]): HTMLElement { const e = document.createElement(tag); for (const k of Object.keys(o)) { const v = o[k]; if (v === undefined || v === false) continue; if (k === 'on') e.addEventListener('click', v); else if (k === 'cls') e.className = v; else e.setAttribute(k, v === true ? '' : String(v)); } for (const k of kids) if (k) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); return e; }
const clear = (e: Node) => { while (e.firstChild) e.removeChild(e.firstChild); }, stage = document.getElementById('stage')!, page = document.getElementById('page')!, tell = document.getElementById('tell')!;
const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000)), clock = (s: number) => `${Math.floor(s / 60)}:${('0' + Math.floor(s % 60)).slice(-2)}`;
function fit() { const k = Math.min(innerWidth / W, innerHeight / H); stage.style.transform = `translate(${(innerWidth - W * k) / 2}px,${(innerHeight - H * k) / 2}px) scale(${k})`; } addEventListener('resize', fit); fit();
let told = 0; function say(t: string) { tell.textContent = t; tell.className = 'on'; clearTimeout(told); told = window.setTimeout(() => { tell.className = ''; }, 5000); }

// ---- moving about with the arrows; the pointer takes the focus with it
let panel: HTMLElement | null = null; // the volume panel, while it is open
const spots = () => (Array.prototype.slice.call((panel || stage).querySelectorAll('.f')) as HTMLElement[]).filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent);
function go(dx: number, dy: number) {
  const all = spots(), at = document.activeElement as HTMLElement; if (all.indexOf(at) < 0) { all[0] && all[0].focus(); return; }
  const a = at.getBoundingClientRect(); let best: HTMLElement | null = null, least = Infinity;
  for (const e of all) { if (e === at) continue; const b = e.getBoundingClientRect(), ahead = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : dy > 0 ? b.top - a.bottom : a.top - b.bottom; if (ahead < -4) continue; const aside = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right), off = dx ? Math.abs(b.top + b.bottom - a.top - a.bottom) / 2 : Math.abs(b.left + b.right - a.left - a.right) / 2, d = Math.max(0, ahead) + aside * 4 + off * 0.15; if (d < least) { least = d; best = e; } }
  if (best) best.focus();
}
const typing = () => document.activeElement instanceof HTMLInputElement; let back: () => void = leave, gazing: null | { wake(): void; stop(): void; awake(): boolean } = null;
function leave() { const tv = (window as any).webOSSystem || (window as any).PalmSystem; if (tv && tv.platformBack) tv.platformBack(); } // LG asks for its own question here
addEventListener('keydown', (e) => {
  const k = e.keyCode; whole(); if (k === 403 || k === 406) { const h: Hand = k === 403 ? 'music' : 'words'; quiet(h); say(`${NAMES[h]}: ${state.mute[h] ? 'muted' : 'on'}`); return; } // red and blue, on remotes that have them
  if (k === KEY.back || k === 27) { e.preventDefault(); if (gazing) gazing.stop(); else if (panel) shut(); else if (typing()) { const n = document.getElementById('keep'); n && n.focus(); } else back(); return; }
  if (gazing) { const was = gazing.awake(); gazing.wake(); if (!was) { e.preventDefault(); return; } } else if (panel) stay();
  if (typing() && (k === KEY.left || k === KEY.right)) return; if (k >= 37 && k <= 40) { e.preventDefault(); go(k === KEY.left ? -1 : k === KEY.right ? 1 : 0, k === KEY.up ? -1 : k === KEY.down ? 1 : 0); }
});
document.addEventListener('mouseover', (e) => { let t = e.target as HTMLElement | null; while (t && t !== document.body) { if (t.className && String(t.className).split(' ').indexOf('f') >= 0) { if (!typing()) t.focus(); return; } t = t.parentElement; } });
addEventListener('click', () => whole());
/** As an app the TV gives the whole screen anyway; its browser must be asked. */
function whole() { const d = document as any; if ((window as any).webOSSystem || (window as any).PalmSystem || d.fullscreenElement || d.webkitFullscreenElement) return; const el = d.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) try { const p = f.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) { /* as it is */ } }

// ---- small pieces
const chip = (on: boolean, text: string, act: () => void, key: string, more = '') => h('button', { cls: 'f chip' + (on ? ' picked' : '') + more, on: act, 'data-k': key, 'aria-pressed': on ? 'true' : 'false' }, text);
const button = (text: string, act: () => void, key: string, main = false) => h('button', { cls: 'f btn' + (main ? ' main' : ''), on: act, 'data-k': key, id: key }, text);
const row = (title: string, ...kids: Kid[]) => h('section', { cls: 'row' }, h('h2', {}, title), h('div', { cls: 'chips', role: 'group', 'aria-label': title }, ...kids));
/** Shows a screen and keeps the focus where it was, if that place still exists. */
function show(screen: HTMLElement, to: () => void, first?: string, into: HTMLElement = page) { const was = (document.activeElement && document.activeElement.getAttribute('data-k')) || ''; clear(into); into.appendChild(screen); back = to; const find = (k?: string) => (k ? (stage.querySelector(`[data-k="${k}"]`) as HTMLElement | null) : null), e = first ? find(first) : find(was); (e || spots()[0] || document.body).focus(); }

// ---- voices
const scripts: { [v: string]: Promise<{ [t: string]: string }> } = {}, clips: { [k: string]: Promise<AudioBuffer> } = {};
function voice(v: string) { return scripts[v] || (scripts[v] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = `voice-${v}.js`; s.onload = () => ok((window as any).VOICE[v]); s.onerror = () => { delete scripts[v]; no(new Error('The voice could not be read.')); }; document.head.appendChild(s); })); }
function clip(text: string): Promise<AudioBuffer> { const v = state.voice, k = `${v}|${text}`; return clips[k] || (clips[k] = voice(v).then((all) => { const s = atob(all[text]), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new Promise<AudioBuffer>((ok, no) => void sound().a.decodeAudioData(b.buffer as ArrayBuffer, ok, no)); }).catch((e) => { delete clips[k]; throw e; })); }
const spokenOwn = (id: string): Promise<AudioBuffer | null> => getSpoken(id).then((s) => { if (!s) return null; const x = spread(s.sound), b = sound().a.createBuffer(1, x.length, s.rate); b.getChannelData(0).set(x); return b; }).catch(() => null);
type Line = { text: string; id?: string; spoken?: boolean };
const chosen = (): Line[] => (LINES.filter((t) => state.ready.indexOf(t) >= 0).map((text) => ({ text })) as Line[]).concat(state.own.filter((o) => o.on));
/** Says one sentence softly. Gives nothing back where neither a recording nor a voice of the TV exists. */
async function aside(l: Line): Promise<Playing | null> { if (!l.id) return play(await clip(l.text), 1, true); const b = l.spoken ? await spokenOwn(l.id) : null; return b ? play(b, 1, true) : ownVoice() ? sayOwn(l.text, levelNow('words')) : null; }
let trying: Playing | null = null; async function hear(l: Line) { sound(); if (state.mute.words) say('Affirmations are muted. Press Volume to hear them.'); if (trying) trying.stop(); try { trying = await aside(l); if (!trying) say('This TV has no voice for this sentence. It will appear as quiet words.'); } catch (e) { say('This voice could not be played.'); } }

// ---- pictures
const gl2 = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } })(), paths = typeof DOMMatrix !== 'undefined' && 'addPath' in Path2D.prototype, DRAWN = ['yantra', 'mandala', 'ram'], can = (id: string) => id === 'pattern' || (DRAWN.indexOf(id) >= 0 ? paths : gl2), nameOf = (id: string) => (SCENES.filter((s) => s[0] === id)[0] || SCENES[0])[1];
/** Puts a picture into a box and keeps it moving. Gives back how to end it. */
function picture(id: string, box: HTMLElement, w: number, hh: number, full: boolean): () => void {
  if (!can(id)) id = 'pattern'; if (id === 'pattern') { pattern(box, w, hh, full); return () => {}; }
  const cv = document.createElement('canvas'); let share = full ? (DRAWN.indexOf(id) >= 0 ? 1 : 0.67) : 0.8, raf = 0, last = 0, t = 0, slow = 0, seen = 0, dead = false; const size = () => { cv.width = Math.round(w * share); cv.height = Math.round(hh * share); }; size(); cv.className = 'scene'; box.appendChild(cv); const p = painter(cv, id as SceneId); if (!p) { box.removeChild(cv); pattern(box, w, hh, full); return () => {}; }
  const paint = (now: number) => { if (dead) return; raf = requestAnimationFrame(paint); if (now - last < 30) return; const dt = last ? now - last : 0; last = now; t += Math.min(100, dt) / 1000; if (dt && ++seen > 10) { slow = slow * 0.9 + dt * 0.1; if (seen > 40 && slow > 50 && share > 0.34) { share *= 0.8; seen = 0; slow = 0; size(); } } p.draw(t, (1 - Math.cos((t / 10) * Math.PI * 2)) / 2); }; // an older TV draws fewer points rather than fewer moments
  raf = requestAnimationFrame(paint); return () => { dead = true; cancelAnimationFrame(raf); p.stop(); };
}

/** The same picture as in the film, from the same moment on. It takes over while the picture draws away into black, which a film cannot do. */
function follow(id: string, box: HTMLElement, at: number): () => void {
  const w = innerWidth, hh = innerHeight; if (id === 'pattern') { pattern(box, w, hh, true, at); return () => {}; } const cv = document.createElement('canvas'), share = DRAWN.indexOf(id) >= 0 ? 1 : 0.67; cv.width = Math.round(w * share); cv.height = Math.round(hh * share); cv.className = 'scene'; box.appendChild(cv); const p = can(id) ? loopPainter(cv, id) : null; if (!p) return () => {};
  const from = Date.now(), L = loopOf(id); let raf = 0; const paint = () => { const t = (at + (Date.now() - from) / 1000) % L; p.draw(t, breathAt(t)); raf = requestAnimationFrame(paint); }; paint(); return () => { cancelAnimationFrame(raf); p.stop(); };
}

// ---- music: recordings that lie in the app, or the app's own notes
const MUSIC: [string, string][] = __SOUNDS__.map((t, i) => [`r${i}`, t] as [string, string]).concat([['notes', 'Seven soft notes'], ['none', 'Silence']]), musicNow = () => (MUSIC.some((m) => m[0] === state.sound) ? state.sound : MUSIC[0][0]), tapes: { [k: string]: Promise<AudioBuffer> } = {};
const tape = (k: string) => tapes[k] || (tapes[k] = part(`sounds/${k.slice(1)}`).then((b) => new Promise<AudioBuffer>((ok, no) => void sound().a.decodeAudioData(b.buffer as ArrayBuffer, ok, no))).catch((e) => { delete tapes[k]; throw e; }));
/** Starts the chosen music; a recording begins as soon as it is read. */
function music(): Music { const k = musicNow(); if (k === 'none') return { stop() {} }; if (k === 'notes') return notes(); let m: Music | null = null, gone = false; tape(k).then((b) => { if (!gone) m = record(b); }, () => say('This sound could not be played.')); return { stop(s) { gone = true; if (m) m.stop(s); } }; }
let taste: Music | null = null, tasting = 0; function sample(s: number) { clearTimeout(tasting); if (!taste) taste = music(); tasting = window.setTimeout(hush, s * 1000); } function hush() { clearTimeout(tasting); if (taste) taste.stop(0.8); taste = null; }

// ---- volume: one hand for each kind of sound, on every screen; it goes away by itself
const NAMES: { [k in Hand]: string } = { music: 'Music', words: 'Affirmations', guide: 'Guide' }, HANDS: Hand[] = ['music', 'words', 'guide']; let changed: (() => void)[] = [];
const apply = () => { for (const k of HANDS) level(k, state.level[k], state.mute[k]); }; apply();
function turn(k: Hand, by: number) { state.level[k] = Math.max(0, Math.min(10, state.level[k] + by)); state.mute[k] = false; save(); apply(); changed.forEach((f) => f()); } function quiet(k: Hand) { state.mute[k] = !state.mute[k]; save(); apply(); changed.forEach((f) => f()); }
function hands(which: Hand[], then: (k: Hand) => void): HTMLElement {
  const box = h('div', { cls: 'hands' }); changed = []; for (const k of which) { const bar = h('div', { cls: 'bar', role: 'img' }, h('i')), mute = h('button', { cls: 'f mute', 'data-k': `mute-${k}`, on: () => { quiet(k); then(k); } }), side = (by: number) => h('button', { cls: 'f step', 'data-k': `${by < 0 ? 'less' : 'more'}-${k}`, 'aria-label': `${NAMES[k]} ${by < 0 ? 'softer' : 'louder'}`, on: () => { turn(k, by); then(k); } }, by < 0 ? '−' : '+');
    const draw = () => { const m = state.mute[k]; (bar.firstChild as HTMLElement).style.width = `${state.level[k] * 10}%`; bar.className = 'bar' + (m ? ' off' : ''); bar.setAttribute('aria-label', `${NAMES[k]} ${m ? 'muted' : `${state.level[k]} of 10`}`); mute.textContent = m ? 'Muted' : 'Mute'; mute.className = 'f mute' + (m ? ' picked' : ''); mute.setAttribute('aria-label', `${m ? 'Unmute' : 'Mute'} ${NAMES[k]}`); }; draw(); changed.push(draw); box.appendChild(h('div', { cls: 'hand' }, h('span', {}, NAMES[k]), mute, side(-1), bar, side(1))); } return box;
}
let leaving = 0, from: Element | null = null; function stay() { clearTimeout(leaving); leaving = window.setTimeout(shut, 7000); }
function shut() { if (!panel || gazing) return; clearTimeout(leaving); const o = panel; panel = null; o.parentNode && o.parentNode.removeChild(o); hush(); const e = from as HTMLElement | null; (e && e.parentNode ? e : spots()[0] || document.body).focus(); }
function volume() { if (panel || gazing) return; from = document.activeElement; panel = h('div', { cls: 'mixer', role: 'dialog', 'aria-label': 'Volume' }, hands(HANDS, (k) => { stay(); if (k === 'music') sample(8); else if (k === 'words') void hear(chosen()[0] || { text: LINES[0] }); else void clip(GUIDE.hello).then((b) => { if (trying) trying.stop(); trying = play(b, 1); }).catch(() => {}); })); panel.addEventListener('mousemove', stay); stage.appendChild(panel); stay(); const e = panel.querySelector('[data-k=more-music]') as HTMLElement | null; e && e.focus(); }
document.getElementById('corner')!.addEventListener('click', volume);

// ---- first screen
let endLook: (() => void) | null = null;
function home(first?: string) {
  const look = h('div', { cls: 'look', 'aria-hidden': 'true' }), right = h('div', { cls: 'right' }), all = h('main', { cls: 'home' }, h('div', { cls: 'left' }, h('h1', {}, 'Suprasuta Gaze'), look, button('Begin', () => void gaze(), 'begin', true), h('p', { cls: 'small' }, `Version ${__VERSION__} · © Suprasūtā · Free for personal, non-commercial use only`)), right);
  const fill = () => { const n = chosen().length, mid = (k: number) => (k ? `${n} chosen` : 'None chosen');
    show(h('div', {}, row('How long', ...TIMES.map((m) => chip(state.min === m, m === 1 ? '1 min' : `${m} min`, () => { state.min = m; save(); fill(); }, `min${m}`, ' time'))), row('Repeat', ...ROUNDS.map(([k, t]) => chip(state.times === k, t, () => { state.times = k; save(); fill(); }, `round${k}`))),
      h('div', { cls: 'two' }, row('Picture', chip(false, `${nameOf(state.picture)} ›`, () => pictures(), 'picture')), row('Affirmations', chip(false, `${mid(n)}, voice ${(VOICES.filter((v) => v[0] === state.voice)[0] || VOICES[0])[1].split(',')[0]} ›`, () => words(), 'words'))),
      row('Sound', ...MUSIC.map(([k, t]) => chip(musicNow() === k, t, () => { state.sound = k; save(); hush(); fill(); if (k !== 'none') { sound(); sample(8); } }, `sound-${k}`))), row('Spoken guide', chip(state.guide, 'On', () => { state.guide = true; save(); fill(); }, 'guide1'), chip(!state.guide, 'Off', () => { state.guide = false; save(); fill(); }, 'guide0')),
      h('p', { cls: 'small' }, state.min >= 15 || state.times !== 1 ? 'Blink whenever you like. For a long gaze, let the room have a little light, and stop if your eyes ache or you feel unwell.' : 'Press Back on the remote to stop at any moment.')), leave, undefined, right); };
  if (endLook) endLook(); clear(page); page.appendChild(all); endLook = picture(state.picture, look, 520, 520, false); fill(); const e = stage.querySelector(`[data-k="${first || 'begin'}"]`) as HTMLElement | null; e && e.focus();
}
const ANY = SCENES.some((x) => !!filmOf(x[0]));
function pictures() { const pick = (id: string) => { state.picture = id; save(); home('picture'); }; show(h('main', { cls: 'page' }, h('h1', {}, 'Picture'), h('div', { cls: 'scenes' }, ...SCENES.filter((s) => can(s[0])).map(([id, n]) => h('button', { cls: 'f scenebtn' + (state.picture === id ? ' picked' : ''), on: () => pick(id), 'data-k': id, 'aria-pressed': state.picture === id ? 'true' : 'false' }, h('img', { src: `thumb-${id}.${__FILMS__[id] ? 'webp' : 'jpg'}`, alt: '' }), h('span', {}, n)))), h('p', { cls: 'small' }, `${ANY ? 'On this TV each picture plays as a film in 4K.' : 'The Suprasuta pattern is the smoothest on a TV. Others are drawn with fewer points if the TV is slow.'}`)), () => home('picture'), state.picture); }

// ---- affirmations
let tab = 0;
function words(first?: string) {
  const flip = (list: string[], t: string) => { const i = list.indexOf(t); i < 0 ? list.push(t) : list.splice(i, 1); save(); words(); }, own = tab === GROUPS.length, tick = (on: boolean) => h('i', { cls: 'tick' + (on ? ' yes' : '') });
  const list = own ? (state.own.length ? state.own.map((o) => h('div', { cls: 'ownrow' }, h('button', { cls: 'f line', 'data-k': o.id, 'aria-pressed': o.on ? 'true' : 'false', on: () => { o.on = !o.on; save(); words(); } }, tick(o.on), o.text), h('button', { cls: 'f btn', 'data-k': o.id + 'h', on: () => void hear(o) }, 'Hear it'), h('button', { cls: 'f btn', 'data-k': o.id + 'x', on: () => sure(`Remove “${o.text}”?`, () => { state.own = state.own.filter((x) => x !== o); save(); void dropSpoken(o.id).catch(() => {}); words('add'); }, () => words(o.id + 'x')) }, 'Remove'))) : [h('p', { cls: 'empty' }, 'Your own sentences appear here. Speak one into the remote, or add them with your phone.')])
    : GROUPS[tab][1].map((t, i) => h('button', { cls: 'f line', 'data-k': `l${i}`, 'aria-pressed': state.ready.indexOf(t) >= 0 ? 'true' : 'false', on: () => { const was = state.ready.indexOf(t) >= 0; if (!was) void hear({ text: t }); flip(state.ready, t); } }, tick(state.ready.indexOf(t) >= 0), t));
  const box = h('div', { cls: 'lines' }, ...list), old = stage.querySelector('.lines'), top = old ? old.scrollTop : 0;
  show(h('main', { cls: 'page' }, h('h1', {}, 'Affirmations'), h('div', { cls: 'chips tabs' }, ...GROUPS.map((g, i) => chip(tab === i, g[0], () => { tab = i; words(); }, `tab${i}`)), chip(own, `My own (${state.own.length})`, () => { tab = GROUPS.length; words(); }, 'tabown')), box,
    h('div', { cls: 'two' }, h('div', { cls: 'chips' }, button('Add with the remote', () => add(), 'add', own), button('Add with my phone', () => phone(), 'phone', own)), h('p', { cls: 'small' }, `${chosen().length} chosen. They are spoken softly, one after another.`)),
    h('div', { cls: 'three' }, row('Voice', ...VOICES.map(([v, n]) => chip(state.voice === v, n.split(',')[0], () => { state.voice = v; save(); words(); void hear({ text: GUIDE.hello }); }, v))), row('Pause between', ...([[5, 'Short'], [20, 'Medium'], [60, 'Long']] as [number, string][]).map(([x, n]) => chip(state.gap === x, n, () => { state.gap = x; save(); words(); }, `gap${x}`))))), () => home('words'), first); box.scrollTop = top; const f = document.activeElement as HTMLElement | null; if (f && box.contains(f) && f.scrollIntoView) { const a = f.getBoundingClientRect(), b = box.getBoundingClientRect(); if (a.bottom > b.bottom || a.top < b.top) f.scrollIntoView(); }
}
function sure(q: string, yes: () => void, no: () => void) { show(h('main', { cls: 'page ask' }, h('h1', {}, q), h('div', { cls: 'chips' }, button('Keep it', no, 'no', true), button('Remove', yes, 'yes'))), no, 'no'); }
const room4 = () => state.own.length < MAX_OWN, newId = () => `o${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, tidy = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
/** LG opens its keyboard for the field. Its microphone, or the one on the Magic Remote, writes what is said into it. */
function add() {
  if (!room4()) return say(`There are ${MAX_OWN} sentences. Remove one first.`); const field = h('input', { cls: 'f field', type: 'text', maxlength: MAX_TEXT, 'data-k': 'field', placeholder: 'Press OK here, then speak', 'aria-label': 'Your sentence', autocomplete: 'off' }) as HTMLInputElement;
  const keep = () => { const t = tidy(field.value); if (!t) { say('Say or type a sentence first.'); return field.focus(); } if (state.own.some((o) => o.text.toLowerCase() === t.toLowerCase())) return say('You already have this sentence.'); state.own.push({ id: newId(), text: t, on: true }); if (!save()) { state.own.pop(); return say('The TV could not store it.'); } tab = GROUPS.length; words('add'); say('Kept.'); };
  field.addEventListener('keydown', (e) => { if (e.keyCode === 13 && field.value.trim()) { e.preventDefault(); const k = document.getElementById('keep'); k && k.focus(); } });
  show(h('main', { cls: 'page' }, h('h1', {}, 'Say your sentence'), h('div', { cls: 'fieldrow' }, field, button('Keep it', keep, 'keep', true)), h('ol', { cls: 'steps' }, h('li', {}, 'Press OK on the field. The keyboard of the TV opens.'), h('li', {}, 'Press the microphone button on your Magic Remote and say your sentence, close to the remote.'), h('li', {}, 'Check the words, close the keyboard with Back, and press Keep it.')),
    h('p', { cls: 'small' }, ownVoice() ? 'The TV turns your voice into words, and its own voice reads them softly during the gaze.' : 'The TV gives this app your words, not your recorded voice, and it has no voice of its own for them. They appear as quiet words under the picture. To hear them spoken, add them with your phone.'), h('p', { cls: 'small' }, 'Short sentences about yourself, in the present tense, work best.')), () => words('add'), 'field');
}

// ---- the phone
let linking = 0;
function phone() {
  if (!room4()) return say(`There are ${MAX_OWN} sentences. Remove one first.`); const mine = ++linking, code = newCode(), at = `${__SITE__}/tv.html`, status = h('p', { cls: 'status', role: 'status' }, 'Waiting for your phone…'), pic = h('canvas', { cls: 'qr', role: 'img', 'aria-label': 'QR code for your phone' }) as HTMLCanvasElement; const q = qr(0, 'M'); q.addData(`${at}#${code}`); q.make();
  const n = q.getModuleCount(), px = Math.floor(440 / (n + 8)); pic.width = pic.height = px * (n + 8); const g = pic.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, pic.width, pic.width); g.fillStyle = '#000'; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * px, (y + 4) * px, px, px);
  const quit = () => { linking++; tab = GROUPS.length; words('phone'); }; show(h('main', { cls: 'page' }, h('h1', {}, 'Add with your phone'), h('div', { cls: 'link' }, pic, h('div', {}, h('ol', { cls: 'steps' }, h('li', {}, 'Point your phone’s camera at the picture and open the link.'), h('li', {}, 'Write or speak your sentences there. You can record your own voice, or let Heart speak them.'), h('li', {}, 'Press Send to the TV. They appear here by themselves.')), h('p', { cls: 'small' }, 'No camera? Open ', h('b', {}, at.replace(/^https?:\/\//, '')), ' and type ', h('b', { cls: 'code' }, pretty(code))), status)),
    h('div', { cls: 'chips' }, button('Done', quit, 'done', true), button('Show a new code', () => phone(), 'again')), h('p', { cls: 'small' }, 'Your sentences travel locked; only this TV can open them. The code works for ten minutes.')), quit, 'done');
  void (async () => {
    const k = keysOf(code), until = Date.now() + LIFE * 1000, url = (way: string, i: number) => `${__SITE__}/api/online/tv?room=${k.room}&way=${way}&n=${i}`; let i = 0, bad = 0, got = 0;
    while (linking === mine && Date.now() < until) {
      try { const r = await fetch(url('phone', i), { cache: 'no-store' }); if (linking !== mine) return; if (r.status === 204) { if (bad) status.textContent = got ? `${got} arrived. Waiting for more…` : 'Waiting for your phone…'; bad = 0; await wait(2.5); continue; } if (!r.ok) throw new Error(String(r.status));
        const { head, body } = open<Parcel>(k.key, 'phone', i, await r.text()), text = tidy(String(head.text || '')); let ok = false, why = ''; const same = state.own.filter((o) => o.text.toLowerCase() === text.toLowerCase())[0];
        if (!text) why = 'empty'; else if (!same && !room4()) why = 'full'; else { const o = same || { id: newId(), text, on: true }; try { if (body.length && head.rate! >= 8000 && head.rate! <= 48000) { await putSpoken(o.id, { rate: head.rate!, sound: body }); o.spoken = true; } if (!same) state.own.push(o); o.on = true; ok = save(); if (!ok && !same) state.own.pop(); } catch (e) { why = 'store'; } }
        await fetch(url('tv', i), { method: 'POST', headers: { 'content-type': 'text/plain' }, body: seal(k.key, 'tv', i, { ok, why }) }); i++; if (ok) got++; status.textContent = ok ? `Arrived: “${text}” (${got} so far)` : why === 'full' ? 'There is no room for more sentences.' : 'One sentence could not be stored.'; status.className = 'status good';
      } catch (e) { if (linking !== mine) return; if (++bad > 1) { status.textContent = 'The website cannot be reached just now. Trying again…'; status.className = 'status'; } await wait(Math.min(15, 3 * bad)); }
    }
    if (linking === mine) status.textContent = 'This code has run out. Press Show a new code.';
  })();
}

// ---- the screen must stay on. LG starts its screen saver unless a video fills the screen, so one always plays while the app is open: a silent black one behind the menus, the film itself during the gaze
const reel = document.getElementById('still') as HTMLVideoElement; let filming = false; const roll = () => { const p = reel.play(); if (p && p.catch) p.catch(() => {}); };
function black() { filming = false; reel.src = 'still.mp4'; reel.loop = true; roll(); } reel.addEventListener('ended', () => { if (!filming) { reel.currentTime = 0; roll(); } }); setInterval(() => { if (!filming && !document.hidden && reel.paused) roll(); }, 4000); document.addEventListener('visibilitychange', () => { if (!document.hidden && !filming) roll(); }); black();

// ---- the gaze itself
/** When each guiding sentence is due, in seconds. A short gaze has only the first ones. */
export function script(total: number): [number, GuideId][] { const s: [number, GuideId][] = [[0, 'sit'], [14, 'breathe']]; if (total < 120) return s; s.push([Math.max(30, total * 0.14), 'blur'], [Math.max(48, total * 0.28), 'pass']); if (total >= 180) s.push([total * 0.42, 'count']); s.push([Math.min(total * 0.78, total - 48), 'stay'], [total - 30, 'back']); return s; }
async function gaze() {
  if (gazing) return; sound(); hush(); if (trying) trying.stop(); if (endLook) { endLook(); endLook = null; } const total = state.min * 60, lines = chosen(), id = can(state.picture) || filmOf(state.picture) ? state.picture : 'pattern', began = Date.now();
  const box = h('div', { cls: 'gazing', role: 'dialog', 'aria-label': 'Gaze', tabindex: '-1' }), lens = h('div', { cls: 'lens' }), drift = h('div', { cls: 'drift' }), veil = h('div', { cls: 'veil' }), still = h('p', { cls: 'quiet', 'aria-hidden': 'true' }), rest = h('p', { cls: 'rest', 'aria-hidden': 'true' }, 'Rest your eyes. Blink slowly.');
  const left = h('span', { role: 'timer' }), stopper = h('button', { cls: 'f btn', 'data-k': 'stop', on: () => stop() }, 'Stop'), out = h('div', { cls: 'out' }, h('div', { cls: 'outhead' }, left, stopper), hands(state.guide ? HANDS : ['music', 'words'], () => {})); lens.appendChild(drift); for (const x of [lens, veil, still, rest, out]) box.appendChild(x);
  let ending = false, hurry = false, guide: Playing | null = null, now: Playing | null = null, sleep = 0, awake = false, skip = () => {}, drawn: (() => void) | null = null, film: Film | null = null; document.body.appendChild(box); stage.style.visibility = 'hidden'; panel = out; duck(false);
  const bed = music(), pass = (s: number) => new Promise<void>((ok) => { if (hurry) return ok(); const t = setTimeout(ok, (s * 1000) / fast); skip = () => { clearTimeout(t); ok(); }; }), sleepy = () => { awake = false; box.classList.remove('awake'); const e = document.activeElement as HTMLElement | null; if (e && out.contains(e)) e.blur(); };
  // the film where this TV has one; otherwise, or if it stops, the picture is drawn as it goes
  const draw = () => { if (drawn) { drawn(); drawn = null; } clear(drift); drawn = picture(id, drift, innerWidth, innerHeight, true); }, unfilm = () => { box.classList.remove('film'); if (film) { film.stop(); film = null; } black(); };
  const open4k = async () => { const f = filmOf(id); if (!f) return false; filming = true; film = playFilm(reel, f, () => { film = null; box.classList.remove('film'); black(); if (!ending) draw(); }); const ok = await Promise.race([film.ready, wait(8).then(() => false)]); if (!ok) { if (film) unfilm(); return false; } box.classList.add('film'); return true; };
  const wake = () => { if (Date.now() - began < 1000) return; if (!awake) { awake = true; box.classList.add('awake'); (out.querySelector('[data-k=more-music]') as HTMLElement).focus(); } clearTimeout(sleep); sleep = window.setTimeout(sleepy, 4500); };
  /** Once: it draws away into black. Twice: back to the menu at once. */ function stop() { if (ending) hurry = true; ending = true; skip(); } box.addEventListener('mousemove', wake); box.addEventListener('click', wake); const hide = () => { if (document.hidden) { ending = hurry = true; skip(); } }; document.addEventListener('visibilitychange', hide); gazing = { wake, stop, awake: () => awake }; box.focus();
  for (let round = 1; !ending && (state.times === 0 || round <= state.times); round++) {
    veil.className = 'veil shut'; rest.className = 'rest'; lens.className = 'lens'; clear(drift); if (drawn) { drawn(); drawn = null; } if (!(await open4k())) { draw(); } if (ending && round === 1 && document.hidden) break; veil.className = 'veil'; box.setAttribute('data-round', String(round)); box.setAttribute('data-shows', film ? 'film' : 'drawing');
    const from = Date.now(), t = () => ((Date.now() - from) / 1000) * fast, due = state.guide && round === 1 ? script(total) : [], talk = total >= 120 && due.length ? 34 : 6; let live = true;
    const label = () => { const s = Math.max(0, total - t()); left.textContent = `${clock(s)} left` + (state.times === 1 ? '' : state.times ? `, round ${round} of ${state.times}` : `, round ${round}`); }; label(); const tick = setInterval(() => { label(); while (due.length && t() >= due[0][0]) { const g = due.shift()![1]; void clip(GUIDE[g]).then((b) => { if (!live) return; if (now) now.stop(0.6); if (guide) guide.stop(); duck(true); box.setAttribute('data-guide', g); const p = (guide = play(b, 1)); void p.done.then(() => { if (guide === p) { guide = null; duck(false); } }); }).catch(() => {}); } }, 250);
    void (async () => { await wait((due.length ? 20 : 8) / fast); for (let i = 0; live && lines.length; i++) { while (live && (guide || state.mute.words)) await wait(0.3); if (!live || t() > total - talk) break; const l = lines[i % lines.length]; try { now = await aside(l); if (!live) { if (now) now.stop(); break; } if (now) { box.setAttribute('data-said', String(i + 1)); await now.done; now = null; } else { still.textContent = l.text; still.className = 'quiet on'; await wait(8 / fast); still.className = 'quiet'; await wait(3 / fast); } } catch (e) { await wait(10 / fast); } await wait(state.gap / fast); } })();
    if (!ending) await pass(total); live = false; clearInterval(tick); if (now) (now as Playing).stop(3); still.className = 'quiet'; const last = ending || round === state.times; if (document.hidden) break; if (ending && guide) (guide as Playing).stop(1); if (last) bed.stop(SHRINK + REST);
    // it draws away into black: a film cannot shrink, so the same picture, drawn from the same moment on, takes its place first
    if (film) { clear(drift); lens.className = 'lens joining'; drawn = follow(id, drift, (film as Film).where()); await wait(0.7); unfilm(); }
    lens.className = 'lens going'; await pass(SHRINK); rest.className = 'rest on'; if (last) bell(); await pass(REST);
  }
  document.removeEventListener('visibilitychange', hide); clearTimeout(sleep); if (guide) (guide as Playing).stop(0.5); bed.stop(1); duck(false); if (drawn) (drawn as () => void)(); if (film) unfilm(); gazing = null; panel = null; changed = []; document.body.removeChild(box); stage.style.visibility = ''; home('begin'); const dawn = h('div', { cls: 'dawn', 'aria-hidden': 'true' }); document.body.appendChild(dawn); setTimeout(() => dawn.parentNode && dawn.parentNode.removeChild(dawn), 5000);
}

// ---- the first time
function agree() { show(h('main', { cls: 'page ask' }, h('h1', {}, 'Before you begin'), h('p', {}, 'Rest your eyes on the still centre while everything else turns slowly around it. Breathe in as it grows and out as it shrinks. It is a simple form of focused attention, not a medical treatment.'), h('p', {}, h('b', {}, 'Please skip this'), ' if you have epilepsy or patterns make you unwell, if you have had psychosis or often feel cut off from reality, or while you are looking after someone. It does not flash. You can stop at any moment with Back on the remote.'), h('p', { cls: 'small' }, '© Suprasūtā. Free for personal, non-commercial use only. Everything you choose and add stays on this TV.'), h('div', { cls: 'chips' }, button('I understand', () => { state.agreed = true; save(); home(); }, 'agree', true))), leave, 'agree'); }
const fonts = (document as any).fonts, start = () => (state.agreed ? home() : agree()); if (fonts && fonts.load) void Promise.race([fonts.load('600 62px "Noto Sans Devanagari"', 'ॐ'), wait(2)]).then(start, start); else start();
