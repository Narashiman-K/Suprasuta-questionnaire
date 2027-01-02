// Plays a 4K film of a picture round and round without a seam. The film lies in the app as parts of two seconds; each is handed to the TV's video chip one after the other, and after the last comes the first again.
export type Info = { id: string; seconds: number; each: number; parts: number; codec: string; /** Parts of the opening, and as many of the closing. */ ends?: number; /** The same in Full HD, for TVs that cannot play 4K: its codec. */ small?: string; /** Its folder. */ dir?: string };
declare const __FILMS__: { [id: string]: Info };
type Win = Window & { PART?: (k: string, t: string) => void }; const w = window as unknown as Win, waiting: { [k: string]: (b: Uint8Array) => void } = {};
w.PART = (k, t) => { const f = waiting[k]; delete waiting[k]; if (!f) return; const b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i) & 255; f(b); };
/** A packaged app may not read its own files as data, so each part is a small script that hands itself over, byte for byte. */
export const part = (k: string) => new Promise<Uint8Array>((ok, no) => { const s = document.createElement('script'); waiting[k] = ok; s.charset = 'x-user-defined'; s.src = `${k}.js`; s.onerror = () => { delete waiting[k]; no(new Error('missing')); }; s.onload = () => { if (s.parentNode) s.parentNode.removeChild(s); }; document.head.appendChild(s); });
/** Seconds from one complete picture to the next, as in scripts/film-tv.ts. */
const KEY = 10;
let modest = /[?&]small\b/.test(location.search); // the 4K film did not run on this TV, so Full HD it is until the app starts again
export const settle = () => { const was = modest; modest = true; return !was; };
const plays = (codec: string, w: number, h: number) => typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(`video/mp4; codecs="${codec}"`) && MediaSource.isTypeSupported(`video/mp4; codecs="${codec}"; width=${w}; height=${h}; framerate=30`);
export const filmOf = (id: string): Info | null => { const f = __FILMS__[id]; if (!f) return null; if (!modest && plays(f.codec, 3840, 2160)) return f; return f.small && plays(f.small, 1920, 1080) ? { ...f, codec: f.small, dir: `${id}/small` } : null; };
export type Film = { /** Yes once it really moves, no if this TV cannot play it. */ ready: Promise<boolean>; /** Seconds since it began. */ time(): number; stop(): void };
/** What has been loaded stays in memory up to this size, so a short film is read only once. */
const ROOM = 50e6;
/** Plays the opening, then the film round and round, and after `length` seconds (whole rounds) the closing. */
export function playFilm(v: HTMLVideoElement, f: Info, length: number, failed: () => void): Film {
  const ms = new MediaSource(), url = URL.createObjectURL(ms); const ends = f.ends || 0, last = length / f.each, kept: { [k: string]: Uint8Array } = {}; let dead = false, full = 0, ok = (_: boolean) => {}; const ready = new Promise<boolean>((r) => { ok = r; }), give = () => { if (!dead) { stop(); ok(false); failed(); } };
  v.loop = false; v.src = url; const go = () => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  ms.addEventListener('sourceopen', () => { if (dead || ms.sourceBuffers.length) return; URL.revokeObjectURL(url); void (async () => {
    const b = ms.addSourceBuffer(`video/mp4; codecs="${f.codec}"`), done = () => new Promise<void>((y, n) => { const end = () => { b.removeEventListener('updateend', end); b.removeEventListener('error', bad); y(); }, bad = () => { b.removeEventListener('updateend', end); b.removeEventListener('error', bad); n(new Error('not taken')); }; b.addEventListener('updateend', end); b.addEventListener('error', bad); });
    const dir = `films/${f.dir || f.id}`; let d = done(), gone = 0; b.appendBuffer((await part(`${dir}/start`)) as BufferSource); await d; go();
    /** Lets go of what has been shown, in whole blocks of ten seconds only: a player throws away everything up to the next complete picture, and that must not be the one on the screen. */
    const tidy = async () => { const to = Math.floor((v.currentTime - 2) / KEY) * KEY; if (to > gone) { d = done(); b.remove(0, to); await d; gone = to; } };
    for (let i = 0; !dead; i++) { const shut = i - last; if (shut >= ends) { while (b.updating) await new Promise((r) => setTimeout(r, 50)); if (!dead && ms.readyState === 'open') ms.endOfStream(); return; } const key = shut >= 0 ? `close-${shut}` : i < ends ? `open-${i}` : String(i % f.parts), x = kept[key] || (await part(`${dir}/${key}`)); if (dead) return; if (!kept[key] && shut < 0 && i >= ends && full + x.length < ROOM) { kept[key] = x; full += x.length; } const round = shut >= 0 ? length : Math.floor(i / f.parts) * f.seconds; if (b.timestampOffset !== round) b.timestampOffset = round;
      for (let tries = 0; !dead; tries++) { try { d = done(); b.appendBuffer(x as BufferSource); await d; break; } catch (e) { if (tries > 60 || (e as Error).name !== 'QuotaExceededError') throw e; await new Promise((r) => setTimeout(r, 500)); await tidy(); } } // the chip's memory is full: a moment later there is room
      if (dead) return; await tidy(); while (!dead && (i + 1) * f.each - v.currentTime > 10) await new Promise((r) => setTimeout(r, 400)); }
  })().catch(give); });
  // it must really move; a TV that stops is given one push, then the drawn picture takes over
  let before = -1, still = 0, seen = false; const watch = setInterval(() => { if (document.hidden) return; const t = v.currentTime; if (t >= length + ends * f.each - 1) return; if (t > before + 0.05) { if (!seen && t > 0.2) { seen = true; ok(true); } still = 0; before = t; } else if (++still === 6) go(); else if (still > 16) give(); }, 500);
  function stop() { if (dead) return; dead = true; clearInterval(watch); v.pause(); v.removeAttribute('src'); v.load(); } return { ready, time: () => v.currentTime, stop };
}
