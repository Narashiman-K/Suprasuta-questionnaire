// The finished TV app with its real films, in a browser that can play them (Edge on Windows): do they play in 4K, at the right speed, round the seam, and does the drawn picture take over at the same place?
//   npm run build:tv, then: node tests/e2e/tv-film.ts [folder for pictures] [only these, with commas]
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const shots = process.argv[2], dir = path.resolve(process.env.TV_DIR ?? 'dist-tv'), ids = process.argv[3] ? process.argv[3].split(',') : readdirSync(path.join(dir, 'films')), errors: string[] = []; if (shots) mkdirSync(shots, { recursive: true });
const b = await chromium.launch({ channel: 'msedge', args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', (e) => errors.push(e.message)); const url = pathToFileURL(path.join(dir, 'index.html')).href; await p.goto(url); await p.evaluate(() => localStorage.setItem('gaze', JSON.stringify({ agreed: true, min: 1, times: 1, guide: false, ready: ['I am calm, and my mind is clear.'] })));
const read = () => p.evaluate(() => { const v = document.getElementById('still') as HTMLVideoElement, q = v.getVideoPlaybackQuality(); return { t: v.currentTime, w: v.videoWidth, h: v.videoHeight, lost: q.droppedVideoFrames, all: q.totalVideoFrames, now: performance.now() }; });
for (const [i, id] of ids.entries()) {
  await p.evaluate((id) => { const s = JSON.parse(localStorage.getItem('gaze')!); s.picture = id; localStorage.setItem('gaze', JSON.stringify(s)); }, id); await p.reload(); await p.getByRole('button', { name: 'Begin' }).waitFor(); await p.evaluate(() => (document.querySelector('[data-k=begin]') as HTMLElement).focus()); await p.keyboard.press('Enter'); await p.locator('.gazing[data-shows]').waitFor({ timeout: 15_000 }); assert.equal(await p.getAttribute('.gazing', 'data-shows'), 'film', id);
  await p.waitForTimeout(3000); const a = await read(); await p.waitForTimeout(i === 0 ? 36_000 : 5000); const z = await read(), speed = (z.t - a.t) / ((z.now - a.now) / 1000); assert.deepEqual([z.w, z.h], [3840, 2160]); assert.ok(speed > 0.95 && speed < 1.05, `${id} runs at ${speed}`); if (i === 0) assert.ok(z.t > 30, 'past the seam');
  if (shots) await p.screenshot({ path: path.join(shots, `film-${id}-1.png`) }); await p.keyboard.press('Escape'); await p.locator('.lens.joining').waitFor(); await p.waitForTimeout(660); if (shots) await p.screenshot({ path: path.join(shots, `film-${id}-2.png`) }); await p.locator('.lens.going').waitFor(); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.locator('.gazing').waitFor({ state: 'detached', timeout: 9000 });
  console.log('ok ', id, `4K film, speed ${speed.toFixed(3)}, ${z.lost - a.lost} of ${z.all - a.all} pictures lost${i === 0 ? ', once round the seam' : ''}`);
}
assert.deepEqual(errors, []); await b.close(); console.log('all films play');
