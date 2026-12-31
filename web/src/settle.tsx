import { useCallback, useEffect, useRef, useState } from 'react';
import { ToExtension } from './companion.tsx';
import { Act, api, EXTENSION, ONLINE, say, sure, fileUrl } from './lib.tsx';
import { painter, SCENES, type SceneId } from './scenes.ts';
import { english, gazeLines, HEART, IDEAS, isNarrator, NARRATORS, PAUSE, RECORDED, recording, SAMPLE, SCAN, WISH } from '../../shared/guidance.ts';
import { hums, mix, Stopped, toGif, toVideo } from './movie.ts';
import { bell, clip, DEEPER, deviceVoices, isDevice, NoVoice, play, playDevice, sound, closest, type Playing } from './speak.ts';

export type Done = (score: number, detail: any) => void;
const SENSES: [string, number, string, string][] = [
  ['See', 5, 'Look around and find five things you can see.', 'Choose small things: a scratch, a shadow, the edge of a page.'], ['Touch', 4, 'Notice four things you can feel.', 'The chair under you, your sleeve, the floor, the air on your hands.'],
  ['Hear', 3, 'Listen for three sounds.', 'One near, one far away, one you had stopped noticing.'], ['Smell', 2, 'Find two things you can smell.', 'A page, a cup of tea, soap on your hands. A faint smell counts.'], ['Taste', 1, 'Notice one taste.', 'A sip of water counts, and so does "nothing much".'],
];
/** 5-4-3-2-1: one pass through the five senses, ending on the task. */
export function Senses({ done, label = 'Finish' }: { done: Done; label?: string }) {
  const [k, setK] = useState(0), [n, setN] = useState(0), [next, setNext] = useState(''), skipped = useRef(0), s = SENSES[k], move = () => { setN(0); setK(k + 1); };
  if (!s) return <section className="card teal stack"><h2>You are here</h2><p>Now give your attention one place to go.</p><label>The very next thing I will do is… (optional{label === 'Finish' ? ', goes on your to-do list' : ''})<input autoFocus maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} placeholder="Read page 4" /></label><div><button className="btn main" onClick={() => done(100, { skipped: skipped.current, next, say: next.trim() ? `Your next step: ${next.trim()}. It is on your list. Begin it now, while your mind is quiet.` : 'Begin your task now, while your mind is quiet.' })}>{label}</button></div></section>;
  return <section className="card teal stack" style={{ textAlign: 'center' }}><ol className="senses" aria-label="Five senses">{SENSES.map((x, i) => <li key={x[0]} data-at={i === k} data-ok={i < k}><b>{x[1]}</b>{x[0]}</li>)}</ol><p className="prompt" style={{ margin: '0 auto' }}>{s[2]}</p><p className="soft" style={{ margin: '0 auto' }}>{s[3]}</p>
    <div className="beads" role="img" aria-label={`${n} of ${s[1]} noticed`}>{Array.from({ length: s[1] }, (_, i) => <i key={i} data-ok={i < n} />)}</div>
    <button className="tap" onClick={() => (n + 1 >= s[1] ? move() : setN(n + 1))}>I noticed one</button><button className="btn link" style={{ textAlign: 'center' }} onClick={() => { skipped.current++; move(); }}>Skip this sense</button></section>;
}

// ---- spoken guidance: the narrator of Suprasuta Audiobook Studio, on this device
type Models = { ready: string | null; /** Only in the extension: what the website handed over, already spoken. */ spoken?: string[]; models: { id: string; label: string; about: string; mb: number; state: string; percent: number; error: string | null }[] };
type List = { name: string; lines: string[] }; type Prefs = { guideVoice: string; whisperVoice: string; affirmations: string[]; affirmationLists: List[]; wish: string };
function useVoice() {
  const [p, setP] = useState<Prefs | null>(null), [m, setM] = useState<Models | null>(null), now = useRef<Playing | null>(null), turn = useRef(0), want = useRef(HEART), look = useCallback(() => api<Models>('/speech/models').then(setM).catch(() => {}), []);
  useEffect(() => { void api('/settings').then((x) => { want.current = x.guideVoice; setP({ guideVoice: x.guideVoice, whisperVoice: x.whisperVoice, affirmations: x.affirmations, affirmationLists: x.affirmationLists, wish: x.wish }); }).catch(() => {}); void look(); return () => { turn.current++; now.current?.stop(1.5); }; }, [look]);
  const getting = !!m?.models.some((x) => x.state === 'downloading'); useEffect(() => { if (!getting) return; const t = setInterval(() => void look(), 1000); return () => clearInterval(t); }, [getting, look]);
  const hush = useCallback((s = 0.4) => { turn.current++; now.current?.stop(s); now.current = null; }, []);
  const speak = useCallback((t: string, loud = false) => { hush(); const mine = turn.current; void clip(t, want.current).then((b) => { if (mine !== turn.current) return; const x = (now.current = play(b, 0.85)); void x.done.then(() => { if (now.current === x) now.current = null; }); }).catch(async (e) => { if (EXTENSION && e instanceof NoVoice) { const x = await deviceVoices().then((all) => playDevice(t, closest(all, t, want.current), 0.9)).catch(() => null); if (!x) return; if (mine !== turn.current) return x.stop(); now.current = x; void x.done.then(() => { if (now.current === x) now.current = null; }); return; } if (mine === turn.current && (loud || !(e instanceof NoVoice))) say(e); }); }, [hush]);
  const put = (x: Partial<NonNullable<typeof p>>) => { setP((o) => o && { ...o, ...x }); if (x.guideVoice) want.current = x.guideVoice; return api('/settings', x, 'PUT').then(() => true, (e) => { say(e); return false; }); };
  return { m, look, p, put, speak, hush, talking: useCallback(() => !!now.current, []) };
}
type Guide = ReturnType<typeof useVoice>;
function Pick({ value, set, others = false, same }: { value: string; set: (id: string) => void; others?: boolean; same?: string }) {
  const [more, setMore] = useState<SpeechSynthesisVoice[] | null>(null), foreign = isDevice(value); useEffect(() => { if (others) void deviceVoices().then(setMore); }, [others]);
  const id = (x: SpeechSynthesisVoice) => `device:${x.lang}:${x.name}`, lang = (l: string) => { try { return new Intl.DisplayNames('en', { type: 'language' }).of(l.replace('_', '-')) ?? l; } catch { return l; } }, unknown = foreign && !more?.some((x) => id(x) === value);
  return <select value={value} onChange={(e) => set(e.target.value)}>{same && <option value="">{same}</option>}{(['American', 'British'] as const).map((k) => <optgroup key={k} label={k}>{NARRATORS.filter((n) => n.from === k && (!EXTENSION || RECORDED.includes(n.id) || n.id === value)).map((n) => <option key={n.id} value={n.id}>{n.name}, {n.who}{n.about && `: ${n.about}`}</option>)}</optgroup>)}
    {others && (!!more?.length || unknown) && <optgroup label={EXTENSION ? 'Voices of this computer' : 'Other languages, voices of this device'}>{unknown && <option value={value}>{lang(value.split(':')[1])}</option>}{[...(more ?? [])].sort((x, y) => Number(/[-_]IN$/.test(y.lang)) - Number(/[-_]IN$/.test(x.lang)) || x.lang.localeCompare(y.lang)).map((x) => <option key={id(x)} value={id(x)}>{lang(x.lang)}: {x.name.replace(/^Microsoft /, '').replace(/ - .*$/, '')}</option>)}</optgroup>}</select>;
}
/** Asks once before the voice itself is fetched, and only when something needs it. */
function GetVoice({ v, why }: { v: Guide; why: string }) {
  const m = v.m; if (!m || m.ready) return null; if (EXTENSION) return <p className="note">Your own words are spoken by a voice of this computer. To hear them in the voice you chose, open <a href="https://questionnaire.suprasuta.in/#brain/settle" target="_blank" rel="noreferrer">Suprasuta Questionnaire</a> in this browser, choose Gaze and suggest, and press “Send to the extension” under your affirmations.</p>; const small = m.models.find((x) => x.id === 'kokoro-small'), full = m.models.find((x) => x.id === 'kokoro-full'), busy = m.models.find((x) => x.state === 'downloading'), bad = m.models.find((x) => x.error)?.error;
  return <div className="note stack" style={{ gap: '.5rem' }}><p><strong>{why}</strong> It is fetched once from Hugging Face. After that it speaks here, without internet, and nothing you write is sent anywhere.</p>{bad && <p role="alert">{bad}</p>}{busy ? <div><p aria-live="polite">Fetching the voice: {busy.percent}%</p><div className="bar thin"><i style={{ width: `${busy.percent}%` }} /></div></div> : <div className="row">{small && <Act className="small main" run={async () => { await api(`/speech/models/${small.id}`, {}); await v.look(); }}>Fetch it ({small.mb} MB)</Act>}{full && !ONLINE && <Act className="small" run={async () => { await api(`/speech/models/${full.id}`, {}); await v.look(); }}>Studio quality ({full.mb} MB)</Act>}</div>}</div>;
}
/** Says what it does, and lets you hear it at once. */
function Aloud({ v, on, set, why, own }: { v: Guide; on: boolean; set: (x: boolean) => void; why: string; own?: string }) {
  const g = v.p?.guideVoice ?? HEART, quick = !!recording(SAMPLE, g);
  return <div className="stack" style={{ gap: '.5rem' }}><label className="check"><input type="checkbox" checked={on} onChange={(e) => { sound(); set(e.target.checked); e.target.checked ? v.speak(SAMPLE) : v.hush(); }} />Speak the guidance to me</label><p className="faint">{why}</p>
    {on && v.p && <div className="row"><label>Voice<Pick value={g} set={(x) => { void v.put({ guideVoice: x }); v.speak(SAMPLE); }} /></label><button className="btn small" onClick={() => { sound(); v.speak(SAMPLE, true); }}>Hear it</button></div>}
    {on && !quick && <GetVoice v={v} why="This voice needs to be on your device." />}{!EXTENSION && on && quick && !!own && !recording(own, g) && <GetVoice v={v} why="To hear your own sentence too, the voice needs to be on your device." />}</div>;
}
/** Runs through timed lines. Used by the gaze, the breathing space and the body scan. */
function useScript(lines: [number, string][], on: boolean, aloud: boolean, speak: (t: string) => void, end: () => void) {
  const [t, setT] = useState(0), total = lines.reduce((s, l) => s + l[0], 0), fin = useRef(false); let at = 0, i = 0; while (i < lines.length - 1 && t >= at + lines[i][0]) at += lines[i++][0];
  useEffect(() => { if (!on) return; const from = Date.now() - t * 1000, x = setInterval(() => setT(Math.min(total, Math.floor((Date.now() - from) / 1000))), 250); return () => clearInterval(x); }, [on]); // eslint-disable-line
  useEffect(() => { if (on && aloud) speak(lines[i][1]); }, [i, on]); // eslint-disable-line
  useEffect(() => { if (on && t >= total && !fin.current) { fin.current = true; end(); } }, [t, total, on, end]);
  return { line: lines[i][1], left: total - t, t };
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
export function Guided({ kind, done }: { kind: 'pause' | 'scan'; done: Done }) {
  const lines = kind === 'pause' ? PAUSE : SCAN, [on, setOn] = useState(false), [aloud, setAloud] = useState(false), v = useVoice(), end = useCallback(() => done(100, { say: 'Finished. Notice whether anything has changed, without needing it to.' }), [done]), s = useScript(lines, on, aloud, v.speak, end);
  if (!on) return <section className="card teal stack"><h2>What to do</h2><p>{kind === 'pause' ? 'Three short steps: check in with yourself, come back to the breath, then widen out again.' : 'Move your attention slowly through your body, noticing without judging.'}</p><p className="faint">Do not do this while driving or using machinery. Stop if it makes you uneasy.</p><Aloud v={v} on={aloud} set={setAloud} why="A voice reads each step, so you can close your eyes." /><div><Act className="main" run={async () => { sound(); v.hush(); if (aloud && v.p) await Promise.race([clip(lines[0][1], v.p.guideVoice).catch(() => {}), new Promise((r) => setTimeout(r, 6000))]); setOn(true); }}>Begin</Act></div></section>;
  return <section className="card teal stack" style={{ textAlign: 'center' }}><p className="faint" role="timer" style={{ margin: '0 auto' }}>{clock(s.left)}</p><p className="prompt" aria-live="polite" style={{ margin: '1.5rem auto', minHeight: '5.5rem' }}>{s.line}</p><button className="btn link" style={{ textAlign: 'center' }} onClick={() => done(100, { early: true, say: 'You stopped early. A short pause is still a pause.' })}>Finish early</button></section>;
}

// ---- the gaze
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches, HUES = ['#f0954a', '#e6b450', '#9c8cf0', '#f0954a', '#5fc7c3', '#e6b450', '#9c8cf0'], EDGE = [54, 92, 128, 168, 206, 250, 300, 360], COUNT = [16, 24, 20, 36, 28, 48, 40];
type Ring = { line: Path2D; fill: Path2D; hue: string; alpha: number; speed: number };
/** The app's own pattern as shapes, not pixels, so it is sharp on any screen. The seven rings of the small picture carry on outwards for as far as the screen reaches. */
function rings(reach: number): Ring[] {
  const edge = [...EDGE], out: Ring[] = []; while (edge.at(-1)! < reach) edge.push(edge.at(-1)! + 62 + (edge.length % 3) * 9);
  for (let i = 0; i < edge.length - 1; i++) {
    const inner = edge[i], outer = edge[i + 1], mid = (inner + outer) / 2, w = outer - inner, n = COUNT[i] ?? Math.round((Math.PI * 2 * mid) / (w * [0.75, 1, 0.8, 1][i % 4]) / 4) * 4, line = new Path2D(), fill = new Path2D(), q = w * 0.27;
    for (const r of [inner + 3, outer - 3]) { line.moveTo(r, 0); line.arc(0, 0, r, 0, Math.PI * 2); }
    for (let k = 0; k < n; k++) { const m = new DOMMatrix().rotateSelf((k / n) * 360).translateSelf(0, -mid), a = new Path2D(), f = new Path2D();
      if (i % 4 === 0) { a.moveTo(0, -q); a.quadraticCurveTo(q, 0, 0, q); a.quadraticCurveTo(-q, 0, 0, -q); f.arc(0, 0, 2, 0, 7); }
      else if (i % 4 === 1) { f.moveTo(-q * 0.8, q); f.lineTo(0, -q); f.lineTo(q * 0.8, q); f.closePath(); }
      else if (i % 4 === 2) for (const t of [-0.7, 0, 0.7]) { const e = new Path2D(); e.ellipse(0, -q * 0.5, q * 0.28, q * 0.75, 0, 0, 7); a.addPath(e, new DOMMatrix().rotateSelf((t * 180) / Math.PI)); }
      else { a.moveTo(0, -q); a.lineTo(q * 0.6, 0); a.lineTo(0, q); a.lineTo(-q * 0.6, 0); a.closePath(); f.arc(0, 0, q * 0.2, 0, 7); }
      line.addPath(a, m); fill.addPath(f, m); }
    out.push({ line, fill, hue: HUES[i % 7], alpha: Math.max(0.34, 0.95 - i * 0.09), speed: (i % 2 ? -1 : 1) * Math.max(0.018, 0.075 - i * 0.006) });
  }
  return out;
}
/** Draws one moment of the pattern on a canvas of any size. */
function patternPainter(cv: HTMLCanvasElement, full: boolean) {
  const g = cv.getContext('2d')!; let all: Ring[] = [], unit = 1, w = 0, h = 0;
  return { stop() {}, draw(t: number, breath: number) {
    if (cv.width !== w || cv.height !== h) { w = cv.width; h = cv.height; unit = Math.min(w, h) / 720; all = rings(full ? Math.hypot(w, h) / 2 / unit / 0.95 : 360); }
    const z = unit * (0.95 + breath * 0.05); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#050507'; g.fillRect(0, 0, w, h); g.lineWidth = 1.6;
    for (const r of all) { g.setTransform(z, 0, 0, z, w / 2, h / 2); g.rotate(r.speed * t); g.globalAlpha = r.alpha * (0.82 + breath * 0.18); g.strokeStyle = g.fillStyle = r.hue; g.stroke(r.line); g.fill(r.fill); }
    g.setTransform(z, 0, 0, z, w / 2, h / 2); g.globalAlpha = 0.82 + breath * 0.18; g.fillStyle = '#f0954a'; g.font = '600 62px "Nirmala UI", "Noto Sans Devanagari", "Kohinoor Devanagari", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ॐ', 0, 6);
  } };
}
const NAME = Object.fromEntries(SCENES) as Record<SceneId, string>;
/** A picture that turns slowly around a centre that never moves. `full` fills the whole screen, at the screen's own resolution. */
export function Picture({ id, moving, full = false }: { id: SceneId; moving: boolean; full?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, p = painter(cv, id) ?? (id === 'pattern' ? patternPainter(cv, full) : null); if (!p) { say('This computer cannot draw that picture. Please choose the Suprasuta pattern.'); return; }
    let raf = 0, last = 0, t = 0, dead = false, share = 1, slow = 0, seen = 0;
    const size = () => { const b = cv.getBoundingClientRect(), d = (devicePixelRatio || 1) * share; cv.width = Math.max(2, Math.round(b.width * d)); cv.height = Math.max(2, Math.round(b.height * d)); };
    const paint = (now: number) => {
      if (dead) return; if (moving && !document.hidden) raf = requestAnimationFrame(paint); if (moving && !full && now - last < 32) return; const dt = last ? now - last : 0; last = now; if (moving) t += Math.min(100, dt) / 1000;
      if (full && moving && dt && ++seen > 10) { slow = slow * 0.95 + dt * 0.05; if (seen > 70 && slow > 45 && share > 0.5) { share -= 0.17; seen = 0; slow = 0; size(); } } // smooth matters more than sharp, so an older computer draws slightly fewer points
      p.draw(t, moving ? (1 - Math.cos((t / 10) * Math.PI * 2)) / 2 : 0.5); // ten seconds for one breath, in and out
    };
    const go = () => { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(paint); }, see = new ResizeObserver(() => { size(); go(); }); see.observe(cv); document.addEventListener('visibilitychange', go);
    return () => { dead = true; see.disconnect(); cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', go); p.stop(); };
  }, [id, moving, full]);
  return <canvas ref={ref} className={full ? 'gazefull' : 'gaze'} role="img" aria-label={`${NAME[id]}, turning slowly around a still centre`} />;
}
/** One still of a picture, at any size. */
function shot(id: SceneId, w: number, h: number, type: string): Promise<Blob | null> { const c = document.createElement('canvas'); c.width = w; c.height = h; const p = painter(c, id, true) ?? (id === 'pattern' ? patternPainter(c, true) : null); if (!p) return Promise.resolve(null); p.draw(0, 0.5); return new Promise((ok) => c.toBlob((b) => { p.stop(); ok(b); }, type, 0.85)); }
const small = new Map<SceneId, string>();
function Chooser({ at, set }: { at: SceneId; set: (x: SceneId) => void }) {
  const [, again] = useState(0); useEffect(() => { let on = true; void (async () => { for (const [id] of SCENES) if (on && !small.has(id)) { const b = await shot(id, 320, 200, 'image/jpeg'); if (b) small.set(id, await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(b); })); if (on) again((n) => n + 1); await new Promise((r) => setTimeout(r, 20)); } })(); return () => { on = false; }; }, []);
  return <fieldset className="scenes"><legend>Picture</legend>{SCENES.map(([id, n]) => <label key={id}><input type="radio" name="scene" checked={at === id} onChange={() => set(id)} />{small.has(id) ? <img src={small.get(id)} alt="" /> : <span className="blank" />}<span>{n}</span></label>)}</fieldset>;
}

// ---- sound behind the gaze
const HUM = 'hum';
export const saved = (k: string, or: string) => { try { return localStorage.getItem(k) ?? or; } catch { return or; } }, store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* only a convenience */ } };
/** The app's own sound: seven soft notes, each fading into the next, made as it plays. */
function hum(vol: number) {
  const a = new AudioContext(), out = a.createGain(), soft = a.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 900; out.gain.value = 0; out.gain.linearRampToValueAtTime(vol * 0.5, a.currentTime + 3); soft.connect(out); out.connect(a.destination); let n = 0;
  const note = () => hums(a, soft, a.currentTime, n++); note(); const x = setInterval(note, 14_000);
  return { level: (v: number): void => { out.gain.setTargetAtTime(v * 0.5, a.currentTime, 0.3); }, stop: (s: number): void => { clearInterval(x); out.gain.setTargetAtTime(0, a.currentTime, s / 4); setTimeout(() => void a.close(), s * 1000 + 100); } };
}
/** Plays a file for as long as needed. The end of one round fades into the start of the next, so even a short sound has no gap or click. */
function file(name: string, vol: number) {
  const OVER = 3; let src = '', v = 0, to = vol, step = vol / 60, end = false, playing: HTMLAudioElement[] = [];
  const add = () => { const a = new Audio(src); a.volume = 0; playing.push(a); a.play().catch((e) => { if (!end) say(e.name === 'NotSupportedError' ? 'This device cannot play this sound file. Please choose another.' : 'The sound could not start.'); }); };
  const drop = (a: HTMLAudioElement) => { a.pause(); a.removeAttribute('src'); a.load(); playing = playing.filter((x) => x !== a); };
  const x = setInterval(() => { v = v < to ? Math.min(to, v + step) : Math.max(to, v - step); if (end && v <= 0) { clearInterval(x); playing.forEach(drop); if (src.startsWith('blob:')) URL.revokeObjectURL(src); return; }
    for (const a of [...playing]) { const d = a.duration, t = a.currentTime, long = d > OVER * 4, left = d - t, shape = long ? Math.min(1, a.dataset.first ? 1 : t / OVER, left / OVER) : 1; a.volume = Math.max(0, Math.min(1, v * shape)); if (!end && !a.dataset.next && (long ? left < OVER : a.ended)) { a.dataset.next = '1'; add(); } if (a.ended) drop(a); } }, 50);
  void fileUrl(`/api/sounds/${encodeURIComponent(name)}`).then((u) => { src = u; if (end) return; add(); playing[0].dataset.first = '1'; }).catch(say); return { level: (n: number): void => { to = n; step = Math.max(0.01, n / 60); }, stop: (s: number): void => { end = true; to = 0; step = Math.max(v, 0.01) / (s * 20); } };
}
function useSound() {
  const [list, setList] = useState<string[]>([]), [ready, setReady] = useState(false), [at, setAt] = useState(() => saved('gaze sound', '')), [vol, setVol] = useState(() => Number(saved('gaze volume', '0.5'))), on = useRef<ReturnType<typeof hum> | null>(null), [trying, setTrying] = useState(false), load = useCallback(async () => { setList(await api('/sounds').catch(() => [])); setReady(true); }, []);
  useEffect(() => { void load(); return () => { on.current?.stop(1.5); on.current = null; }; }, [load]); const real = at === HUM || list.includes(at) ? at : '';
  const stop = useCallback((s = 1) => { on.current?.stop(s); on.current = null; setTrying(false); }, []), start = (what = real, v = vol) => { stop(0.4); if (what) on.current = what === HUM ? hum(v) : file(what, v); };
  return { list, ready, at: real, vol, load, start, stop, trying, test: () => { if (trying) stop(); else { start(); setTrying(true); } }, choose: (x: string) => { store('gaze sound', x); setAt(x); stop(0.4); if (x) { start(x); setTrying(true); } }, loud: (v: number) => { store('gaze volume', String(v)); setVol(v); on.current?.level(v); } };
}
function Sound({ s }: { s: ReturnType<typeof useSound> }) {
  const pick = useRef<HTMLInputElement>(null), own = s.at && s.at !== HUM, title = (n: string) => n.replace(/\.[^.]+$/, '');
  return <div className="stack" style={{ gap: '.6rem' }}><label style={{ maxWidth: '24rem' }}>Sound<select value={s.at} onChange={(e) => s.choose(e.target.value)}><option value="">Silence</option><option value={HUM}>Seven soft notes, made by the app</option>{s.list.map((n) => <option key={n} value={n}>{title(n)}</option>)}</select></label>
    {s.at && <div className="row"><label className="row" style={{ gap: '.6rem' }}>Volume<input type="range" min={0.05} max={1} step={0.05} value={s.vol} onChange={(e) => s.loud(+e.target.value)} /></label><button className="btn small" onClick={s.test}>{s.trying ? 'Stop the sound' : 'Hear it'}</button></div>}
    <div className="row"><button className="btn small" onClick={() => pick.current?.click()}>Add your own sound…</button><input ref={pick} type="file" hidden aria-label="Add your own sound" accept=".mp3,.m4a,.mp4,.aac,.ogg,.opus,.wav,.flac,.webm" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const b = new FormData(); b.append('file', f); const x = await api('/sounds', b); await s.load(); s.choose(x.name); say(`Added: ${title(x.name)}`); } catch (y) { say(y); } }} />{own && <Act className="small" run={async () => { if (await sure(`Remove “${title(s.at)}” from this app? The file you added it from is not touched.`)) { const n = s.at; s.choose(''); await api(`/sounds/${encodeURIComponent(n)}`, undefined, 'DELETE'); await s.load(); } }}>Remove this sound</Act>}</div><p className="faint">Sound is there to help you settle. No study shows that a particular frequency heals or changes the brain.</p></div>;
}
/** After a long look, a sudden bright page is hard on the eyes. A black layer stays over the next page and clears slowly. */
function dawn() { const d = document.createElement('div'); d.className = 'dawn'; d.setAttribute('aria-hidden', 'true'); document.body.append(d); setTimeout(() => d.remove(), 7000); }
const SHRINK = 8, REST = 7; // seconds: the picture draws away, then the eyes rest on black
/** Nothing but the picture, edge to edge. The way out appears only when the mouse moves, the screen is touched or a key is pressed. */
function Gazing({ id, line, left, moving, closing, stop, covers = false }: { /** The window already fills the screen, so Esc belongs to this page. */ covers?: boolean; id: SceneId; line: string; left: number; moving: boolean; closing: boolean; stop: () => void }) {
  const box = useRef<HTMLDivElement>(null), [awake, setAwake] = useState(false), out = useRef(stop); out.current = stop;
  useEffect(() => {
    const el = box.current!; let was = false, t = 0, lock: any = null, gone = false; const from = Date.now(); el.focus();
    if (!covers) void el.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); // where that is refused, the picture still covers the whole window
    (navigator as any).wakeLock?.request('screen').then((l: any) => { gone ? void l.release() : (lock = l); }).catch(() => {}); // the screen must not switch off half-way
    const full = () => { if (document.fullscreenElement) was = true; else if (was) { was = false; out.current(); } }, wake = () => { if (Date.now() - from < 1200) return; setAwake(true); clearTimeout(t); t = window.setTimeout(() => setAwake(false), 2500); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.fullscreenElement && !was) out.current(); else wake(); };
    document.addEventListener('fullscreenchange', full); el.addEventListener('pointermove', wake); el.addEventListener('pointerdown', wake); document.addEventListener('keydown', key);
    return () => { gone = true; clearTimeout(t); void lock?.release(); document.removeEventListener('fullscreenchange', full); document.removeEventListener('keydown', key); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []);
  return <div ref={box} className="gazing" data-awake={awake} data-closing={closing} tabIndex={-1} role="dialog" aria-label="Gaze practice"><div className="gazelens" style={{ '--shrink': SHRINK + 's' } as any}><Picture key={id} id={id} moving={moving} full /></div><p className="sr" aria-live="polite">{closing ? 'The picture is fading. Rest your eyes and blink slowly.' : line}</p>{closing && <p className="gazerest" aria-hidden="true">Rest your eyes. Blink slowly.</p>}<div className="gazeout">{!closing && <span role="timer">{clock(left)}</span>}<button className="btn small" onClick={stop}>{closing ? 'Skip' : 'Stop'}</button></div></div>;
}
/** Keeps what is typed: a moment after the last letter, when the field is left, and when the page is closed. */
function useKeep<T>(save: (x: T) => Promise<boolean>) {
  const [state, set] = useState<'' | 'saving' | 'saved' | 'not saved'>(''), wait = useRef<{ x: T; t: number } | null>(null), f = useRef(save); f.current = save;
  const now = useCallback(async () => { const w = wait.current; if (!w) return; clearTimeout(w.t); wait.current = null; set('saving'); set((await f.current(w.x)) ? 'saved' : 'not saved'); }, []);
  useEffect(() => { const out = () => { if (document.hidden) void now(); }; document.addEventListener('visibilitychange', out); addEventListener('pagehide', now); return () => { document.removeEventListener('visibilitychange', out); removeEventListener('pagehide', now); void now(); }; }, [now]);
  return { state, now, later: (x: T) => { if (wait.current) clearTimeout(wait.current.t); wait.current = { x, t: window.setTimeout(() => void now(), 600) }; set('saving'); }, drop: (why: '' | 'not saved') => { if (wait.current) clearTimeout(wait.current.t); wait.current = null; set(why); } };
}
const Kept = ({ s }: { s: string }) => <span className="faint" role="status">{s === 'saving' ? 'Saving…' : s === 'saved' ? 'Saved. It will be here next time.' : s === 'not saved' ? 'Not saved yet.' : ''}</span>;
const linesOf = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);
function Affirmations({ v, vol, setVol }: { v: Guide; vol: number; setVol: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null), [name, setName] = useState(''), kept = v.p?.affirmations ?? [], shown = text ?? kept.join('\n'), lines = linesOf(shown), long = lines.some((x) => x.length > 200) || lines.length > 30, now = useRef<Playing | null>(null), k = useKeep<string[]>((x) => v.put({ affirmations: x })); useEffect(() => () => now.current?.stop(), []); if (!v.p) return null;
  const lists = v.p.affirmationLists, same = lists.find((l) => l.lines.join('\n') === lines.join('\n')), type = (t: string) => { setText(t); const l = linesOf(t); if (l.some((x) => x.length > 200) || l.length > 30) k.drop('not saved'); else k.later(l); }, voice = v.p.whisperVoice || v.p.guideVoice, hear = async () => { sound(); await k.now(); now.current?.stop(); now.current = await aside(lines[0] ?? IDEAS[0], voice, vol); };
  const keep = async () => { const n = name.trim(), rest = lists.filter((l) => l.name.toLowerCase() !== n.toLowerCase()); if (rest.length < lists.length && !(await sure(`Replace your list “${n}” with these lines?`, 'Replace'))) return; if (rest.length >= 30) throw new Error('There are 30 lists already. Remove one first.'); await k.now(); if (await v.put({ affirmationLists: [...rest, { name: n, lines }] })) { setName(''); say(`Kept as “${n}”.`); } };
  return <div className="stack" style={{ gap: '.6rem' }}><label>Your affirmations, one on each line (optional)<textarea rows={4} value={shown} placeholder={IDEAS.join('\n')} onChange={(e) => type(e.target.value)} onBlur={() => void k.now()} /></label><Kept s={k.state} />{long && <p className="note">Please keep to 30 lines of up to 200 letters each. Until then, these lines are not saved.</p>}
    {lists.length > 0 && <div className="row" role="group" aria-label="Your lists"><span className="soft">Your lists:</span>{lists.map((l) => <button key={l.name} type="button" className="btn small" aria-pressed={same?.name === l.name} onClick={() => { type(l.lines.join('\n')); void k.now(); }}>{l.name}</button>)}{same && <Act className="small" run={async () => { if (await sure(`Remove the list “${same.name}”? The lines above stay.`, 'Remove')) await v.put({ affirmationLists: lists.filter((l) => l !== same) }); }}>Remove “{same.name}”</Act>}</div>}
    {lines.length > 0 && !long && !same && <details><summary>Keep these lines as a list of their own</summary><div className="row" style={{ marginTop: '.5rem' }}><label>Name of the list<input maxLength={60} value={name} placeholder="For example: Morning" onChange={(e) => setName(e.target.value)} /></label><Act className="small" disabled={!name.trim()} run={keep}>Keep the list</Act></div></details>}
    <p className="faint">They are spoken softly under the sound, in a slightly deeper voice, once you have settled. Short lines about what you do, in the present tense, work best. {EXTENSION ? 'They stay in this browser on this computer.' : 'They are spoken on this device and sent nowhere. They belong to your profile, so every device that shares your learning has them.'}</p>{!EXTENSION && <ToExtension mine={{ ...v.p, affirmations: long ? kept : lines, wish: v.p.wish }} voice={!!v.m?.ready} />}{!EXTENSION && isNarrator(voice) && lines.some((x) => !english(x)) && <p className="note">These voices speak English only. For another language, choose a voice of this device below. If there is none, add one in Windows under Settings, Time and language, Speech.</p>}{(lines.some((x) => isNarrator(voice) && !recording(x, voice) && !v.m?.spoken?.includes(`${voice}|${x}`)) || (EXTENSION && !!v.p.wish && !recording(v.p.wish, v.p.guideVoice) && !v.m?.spoken?.includes(`${v.p.guideVoice}|${v.p.wish}`))) && <GetVoice v={v} why="To speak your own words, the voice needs to be on your device." />}
    {lines.length > 0 && <div className="row"><label>Affirmation voice<Pick others value={v.p.whisperVoice} same="Same as the guide" set={(x) => void v.put({ whisperVoice: x })} /></label><label>How loud<input type="range" min={0.05} max={1} step={0.05} value={vol} onChange={(e) => setVol(+e.target.value)} /></label><Act className="small" run={hear}>Hear how it sounds</Act></div>}</div>;
}

// ---- a picture that moves, as a file
const SHAPES: Record<string, [string, number, number]> = { wide: ['Wide, for a screen', 16, 9], tall: ['Tall, for a phone', 9, 16], square: ['Square', 1, 1] }, LONG: [number, string][] = [[10, '10 seconds'], [30, '30 seconds'], [60, '1 minute'], [180, '3 minutes'], [300, '5 minutes']];
const sizeOf = (shape: string, short: number): [number, number] => { const [, w, h] = SHAPES[shape], k = short / Math.min(w, h), even = (x: number) => Math.round((x * k) / 2) * 2; return [even(w), even(h)]; }, mb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(n > 2e7 ? 0 : 1)} MB` : `${Math.ceil(n / 1000)} KB`);
function hand(b: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); }
function Movie({ id, v, snd, low }: { id: SceneId; v: Guide; snd: ReturnType<typeof useSound>; low: number }) {
  const [kind, setKind] = useState<'gif' | 'video'>('gif'), [shape, setShape] = useState('wide'), [small, setSmall] = useState(270), [big, setBig] = useState(1080), [secs, setSecs] = useState(30), [bed, setBed] = useState(snd.at), [say2, setSay2] = useState(false), [at, setAt] = useState<number | null>(null), [ok, setOk] = useState(''), stop = useRef(false); useEffect(() => () => { stop.current = true; }, []);
  const said = v.p?.affirmations ?? [], voice = v.p ? v.p.whisperVoice || v.p.guideVoice : '', [w, h] = sizeOf(shape, kind === 'gif' ? small : secs > 60 ? 1080 : big), title = (n: string) => n.replace(/\.[^.]+$/, '');
  const make = async () => {
    stop.current = false; setOk(''); setAt(0); snd.stop(0.3); const c = document.createElement('canvas'); c.width = w; c.height = h; const p = painter(c, id, true) ?? (id === 'pattern' ? patternPainter(c, true) : null), way = { step: setAt, stopped: () => stop.current };
    try {
      if (!p) throw new Error('This computer cannot draw that picture. Please choose the Suprasuta pattern.');
      if (kind === 'gif') { const b = await toGif(c, p, way); hand(b, `${NAME[id]} moving ${w}x${h}.gif`); setOk(`Ready: a GIF of 10 seconds that repeats without a jump, ${mb(b.size)}.`); return; }
      let sheet: AudioBuffer | null = null;
      if (bed || say2) { const lines = say2 ? await Promise.all(said.map((x) => clip(x, voice))) : []; let own: AudioBuffer | undefined; if (bed && bed !== HUM) { const r = await fetch(await fileUrl(`/api/sounds/${encodeURIComponent(bed)}`)), raw = await r.arrayBuffer(); if (raw.byteLength > 150e6) throw new Error('This sound file is too large for a video. Please choose one below 150 MB.'); own = await sound().a.decodeAudioData(raw).catch(() => { throw new Error('This device cannot read that sound file. Please choose another.'); }); } sheet = await mix(secs, { file: own, notes: bed === HUM, vol: snd.vol, lines, quiet: loud(low) * 0.7, deeper: DEEPER }); }
      const { blob } = await toVideo(c, p, secs, sheet, way); hand(blob, `${NAME[id]} ${secs < 60 ? `${secs} s` : `${secs / 60} min`} ${w}x${h}.mp4`); setOk(`Ready: a video ${sheet ? 'with' : 'without'} sound, ${mb(blob.size)}.`);
    } catch (e) { if (!(e instanceof Stopped)) throw e; setOk('Stopped. Nothing was saved.'); } finally { p?.stop(); setAt(null); }
  };
  return <details className="moviebox"><summary>Save it as a moving picture</summary><div className="stack" style={{ marginTop: '.8rem' }}><div className="seg" role="group" aria-label="Kind of file">{([['gif', 'GIF, without sound'], ['video', 'Video, with or without sound']] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={kind === k} disabled={at !== null} onClick={() => { setKind(k); setOk(''); }}>{n}</button>)}</div>
    <fieldset className="grid" disabled={at !== null} style={{ border: 0, padding: 0, margin: 0 }}><label>Shape<select value={shape} onChange={(e) => setShape(e.target.value)}>{Object.entries(SHAPES).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {kind === 'gif' ? <label>Size<select value={small} onChange={(e) => setSmall(+e.target.value)}><option value={270}>Small, good for messages</option><option value={360}>Medium</option><option value={540}>Large, a big file</option></select></label> : <><label>Length<select value={secs} onChange={(e) => setSecs(+e.target.value)}>{LONG.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label>Quality<select value={secs > 60 ? 1080 : big} onChange={(e) => setBig(+e.target.value)}><option value={720}>HD, a smaller file</option><option value={1080}>Full HD</option><option value={2160} disabled={secs > 60}>4K{secs > 60 ? ', up to 1 minute' : ''}</option></select></label><label>Sound of the video<select value={bed} onChange={(e) => setBed(e.target.value)}><option value="">Silence</option><option value={HUM}>Seven soft notes, made by the app</option>{snd.list.map((n) => <option key={n} value={n}>{title(n)}</option>)}</select></label></>}</fieldset>
    {kind === 'video' && said.length > 0 && <label className="check"><input type="checkbox" checked={say2} disabled={at !== null || isDevice(voice)} onChange={(e) => setSay2(e.target.checked)} />Speak my affirmations softly in it{isDevice(voice) ? ' (only with one of the English voices)' : ''}</label>}
    <p className="faint">{kind === 'gif' ? 'One slow breath of ten seconds, again and again. A GIF cannot hold sound. Pictures full of fine points, such as the galaxy, give large files; a video is much smaller and sharper.' : 'An MP4 file that plays in Windows, on phones and in messages. Volume and balance are taken from the settings below. Only use sounds that belong to you if you share it.'} {w} x {h} points. Nothing leaves your device.</p>
    {at !== null ? <div><p role="status">Making it: {Math.floor(at * 100)}%</p><div className="bar thin"><i style={{ width: `${at * 100}%` }} /></div><button type="button" className="btn small" style={{ marginTop: '.6rem' }} onClick={() => { stop.current = true; }}>Stop</button></div> : <div><Act className="small main" run={async () => { sound(); await make(); }}>{kind === 'gif' ? 'Make the GIF' : 'Make the video'}</Act></div>}{ok && <p className="note green" role="status">{ok}</p>}</div></details>;
}
const loud = (v: number) => 0.012 + v * v * 0.5; // a slider that is fine-grained where it matters, at the quiet end
/** One quiet line, from the narrator or from a voice of the device. */
const aside = async (text: string, voice: string, vol: number) => { if (isDevice(voice)) return playDevice(text, voice, loud(vol)); try { return play(await clip(text, voice), loud(vol), true); } catch (e) { if (EXTENSION && e instanceof NoVoice) return playDevice(text, closest(await deviceVoices(), text, voice), loud(vol)); throw e; } };
/** Speaks the affirmations softly one after another, never while the guide is speaking. */
function useAffirmations(on: boolean, lines: string[], voice: string, vol: number, talking: () => boolean, ending: boolean) {
  const over = useRef(ending); over.current = ending;
  useEffect(() => { if (!on || !lines.length) return; let live = true, now: Playing | null = null, told = false; const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
    void (async () => { await wait(20); for (let i = 0; live && !over.current; i = (i + 1) % lines.length) { while (live && talking()) await wait(0.4); if (!live || over.current) break; try { if (!isDevice(voice) && !EXTENSION) await clip(lines[i], voice); if (!live || over.current) break; if (talking()) { i--; await wait(0.5); continue; } now = await aside(lines[i], voice, vol); if (!live) { now.stop(); break; } await now.done; } catch (e) { if (!told) { told = true; if (!(e instanceof NoVoice)) say(e); } await wait(15); } await wait(5); } })();
    return () => { live = false; now?.stop(3); }; }, [on]); // eslint-disable-line
}
/** The picture chosen last time. */
export const pictureNow = (): SceneId => (SCENES.find(([x]) => x === saved('gaze picture', '')) ?? SCENES[0])[0];
/** `auto` begins by itself with the choices of last time; the extension uses it. */
export function Gaze({ done, auto = false }: { done: Done; auto?: boolean }) {
  const [min, setMin] = useState(() => { const m = Number(saved('gaze minutes', '3')); return [3, 5, 10].includes(m) ? m : 3; }), [wish, setWish] = useState(WISH), [move, setMove] = useState(() => (EXTENSION ? saved('gaze moves', still() ? '0' : '1') === '1' : !still())), [aloud, setAloud] = useState(() => saved('gaze guide', '1') === '1'), [on, setOn] = useState(false), [closing, setClosing] = useState(false), [low, setLow] = useState(() => Number(saved('gaze whisper', '0.35'))), touched = useRef(false), v = useVoice(), snd = useSound(), wk = useKeep<string>((x) => v.put({ wish: x })), [id, setId] = useState<SceneId>(pictureNow);
  useEffect(() => { void api('/brain').then((l) => { const x = l.filter((y: any) => y.kind === 'intent').at(-1); if (x) setWish((w) => (w === WISH && !touched.current ? x.data.text : w)); }).catch(() => {}); }, []);
  useEffect(() => { if (v.p?.wish && !touched.current) setWish(v.p.wish); }, [v.p?.wish]); // the sentence of last time
  const lines = useRef<[number, string][]>([[1, '']]), result = useRef<{ detail: any }>({ detail: {} }), timers = useRef<number[]>([]), over = useRef(false);
  const leave = useCallback(() => { if (over.current) return; over.current = true; timers.current.forEach(clearTimeout); dawn(); done(100, result.current.detail); }, [done]);
  // The picture draws away and dims, black follows for a few seconds, and only then does the page come back, slowly.
  const close = useCallback((detail: any) => { if (timers.current.length) return leave(); result.current = { detail }; setClosing(true); v.hush(2); snd.stop(SHRINK + REST); timers.current = [window.setTimeout(() => bell(), SHRINK * 1000), window.setTimeout(leave, (SHRINK + REST) * 1000)]; }, [leave, v.hush, snd.stop]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const end = useCallback(() => close({ minutes: min, say: 'You are back. Begin your task in the next minute, while your mind is quiet.' }), [close, min]), s = useScript(on ? lines.current : [[1, '']], on && !closing, aloud, v.speak, end), said = v.p?.affirmations ?? [];
  useAffirmations(on, said, v.p?.whisperVoice || v.p?.guideVoice || '', low, v.talking, closing || (on && s.left < 34));
  const begin = async () => { sound(); v.hush(); lines.current = gazeLines(min, wish.trim()); if (wish.trim() !== WISH) await api('/brain', { kind: 'intent', data: { text: wish.trim() } }).catch(say);
      if (v.p) { const w = v.p.whisperVoice || v.p.guideVoice, first = [...(aloud ? lines.current.slice(0, 2).map((l) => clip(l[1], v.p!.guideVoice)) : []), ...(isDevice(w) ? [] : said.slice(0, 1).map((x) => clip(x, w)))]; await Promise.race([Promise.allSettled(first), new Promise((r) => setTimeout(r, 8000))]); void (async () => { if (aloud) for (const l of lines.current.slice(2)) await clip(l[1], v.p!.guideVoice).catch(() => {}); if (!isDevice(w)) for (const x of said.slice(1)) await clip(x, w).catch(() => {}); })(); } // the rest is fetched while you settle
      snd.start(snd.at, aloud ? snd.vol * 0.55 : snd.vol); setOn(true); }, began = useRef(false), newest = useRef(begin); newest.current = begin; // the sentence of last time arrives one moment after the settings
  useEffect(() => { if (!auto || began.current || !v.p || !snd.ready) return; began.current = true; setTimeout(() => void newest.current().catch(say), 60); }, [auto, v.p, snd.ready]);
  if (on) return <Gazing covers={auto} id={id} line={s.line} left={s.left} moving={move} closing={closing} stop={() => close({ early: true, say: 'You stopped early, which is fine. Look around the room and stretch before you begin your task.' })} />;
  if (auto) return <div className="gazing" role="status" aria-label="The picture is coming" />;
  return <section className="card violet stack"><h2>What to do</h2><p>The picture fills the whole screen, with nothing else on it. Rest your eyes on the still centre while everything else turns slowly around it. Breathe in as it grows and out as it shrinks, and with each breath out, say your sentence silently. At the end the picture slowly shrinks into black, so your eyes can recover before the page returns.</p><p className="faint">This is a simple form of self-hypnosis: focused attention, plus a suggestion you chose yourself. To stop sooner, press Esc, or move the mouse and press Stop.</p><Chooser at={id} set={(x) => { store('gaze picture', x); setId(x); }} /><div style={{ maxWidth: '17rem', margin: '0 auto', width: '100%' }}><Picture key={id} id={id} moving={move} /></div>{!EXTENSION && <><div style={{ textAlign: 'center' }}><Act className="small" run={async () => { const b = await shot(id, 3840, 2160, 'image/png'); if (!b) throw new Error('This computer could not draw it that large.'); hand(b, `${NAME[id]} 4K.png`); }}>Save as a 4K picture</Act></div><Movie id={id} v={v} snd={snd} low={low} /></>}
    <label>Your sentence, in the present tense<input maxLength={200} value={wish} onChange={(e) => { touched.current = true; setWish(e.target.value); wk.later(e.target.value.trim()); }} onBlur={() => void wk.now()} /></label><Kept s={wk.state} />
    <label style={{ maxWidth: '16rem' }}>How long?<select value={min} onChange={(e) => { store('gaze minutes', e.target.value); setMin(+e.target.value); }}>{[3, 5, 10].map((x) => <option key={x} value={x}>{x} minutes</option>)}</select></label>
    <label className="check"><input type="checkbox" checked={move} onChange={(e) => { store('gaze moves', e.target.checked ? '1' : '0'); setMove(e.target.checked); }} />Let the picture move</label><Sound s={snd} /><Aloud v={v} on={aloud} set={(x) => { store('gaze guide', x ? '1' : '0'); setAloud(x); }} own={wish.trim()} why="A voice guides you through it and says your sentence for you, so your eyes can stay on the centre." /><Affirmations v={v} vol={low} setVol={(n) => { store('gaze whisper', String(n)); setLow(n); }} />
    <p className="note"><strong>Please skip this</strong> if you have epilepsy or patterns make you unwell, if you have had psychosis or often feel cut off from reality, or if you are driving or looking after someone. You stay in control throughout, and can stop at any moment. It does not flash.</p>
    <div><Act className="main" disabled={!wish.trim()} slow="Preparing the voice…" run={begin}>Begin</Act></div></section>;
}
