// The agreement shown before anything else, and the line at the foot of every page.
// Where it is kept: the Windows app's own settings file, or this browser's IndexedDB with a second copy in its local storage.
import { useEffect, useState, type ReactNode } from 'react';
import { Act, ONLINE } from './lib.tsx';
import { device } from './remember.ts';

/** Change this day whenever the meaning of the words below changes. Everyone is then asked once more. */
export const TERMS = '2026-12-30';
export type Agreed = { terms: string; at: string };
const good = (x: unknown): Agreed | null => { const a = x as Agreed | null; return a && typeof a.terms === 'string' && typeof a.at === 'string' ? a : null; };
export async function agreed(): Promise<Agreed | null> {
  if (window.desktop) return good(await window.desktop.agreed());
  const a = good(await device.get('agreement')); if (a) return a;
  try { return good(JSON.parse(localStorage.getItem('sq-agreement') ?? 'null')); } catch { return null; }
}
async function agree() { const a: Agreed = { terms: TERMS, at: new Date().toISOString() }; if (window.desktop) { await window.desktop.agree(a); return; } await device.set('agreement', a); try { localStorage.setItem('sq-agreement', JSON.stringify(a)); } catch { /* a private window may refuse */ } }

const where = ONLINE ? 'on this device, or in the folder or cloud drive you choose' : 'in the folder you choose on this computer';
export const Words = () => <div className="stack terms">
  <h3>What it is</h3><p>A learning aid. Questions, answers and marks are written by software, and by AI if you connect one, so some will be wrong. Check anything important in the original source. Do not rely on it for medical, legal, financial or safety decisions.</p>
  <h3>Your wellbeing</h3><p>The focus, gazing, breathing, affirmation, habit and brain exercises are for general practice. They are not medical or psychological treatment and promise no result. If you have a health condition, or are worried about how you feel, speak to a qualified professional.</p>
  <p className="note amber"><strong>Moving pictures.</strong> The gazing pictures move, glow and turn. Do not use them if you have epilepsy, or if flashing or moving patterns make you unwell. Stop at once if your eyes hurt or you feel dizzy, sick or unwell. Never use them while driving or when you need to stay alert.</p>
  <h3>Your material and privacy</h3><p>Add only material you have the right to use. Everything is kept {where}. It is not encrypted, so anyone who can open that place can read it.</p>
  <p>Some things leave this device, only when you use them: the parts of a book needed for questions go to the AI service you connect, unless you mark that book as private. Every voice speaks on this device.{ONLINE && ' If you allow it, requests to AI services that refuse web pages pass through this website’s server, which does not store them.'}</p>
  <h3>What you may do</h3><p>Free for personal, non-commercial use. You may use it to learn for your job, for an exam or for an interview. You may not sell it, copy it into another product, or present it as your own.</p><p>A company, school or training provider that wants to use it for its staff, students or customers needs a written agreement first: support@suprasuta.in.</p>
  <h3>The free period</h3><p>The app is free now. If that changes one day, you are told at least 30 days before, inside the app. Nobody is charged without agreeing first, and you can always read, export and take away everything you made.</p>
  <h3>No guarantee</h3><p>It is provided as it is, without any guarantee, and as far as the law allows its maker is not responsible for loss that comes from using it. Keep your own copy of anything you cannot afford to lose.</p></div>;

export function Agreement({ done }: { done: () => void }) {
  const [ok, set] = useState(false);
  return <main className="stack" style={{ maxWidth: '46rem', margin: '2vh auto' }} tabIndex={-1}><div style={{ textAlign: 'center' }}><div className="mark" style={{ margin: '0 auto .6rem' }}>स</div><h1>Before you begin</h1></div>
    <section className="card gold stack"><h2>Please read this</h2><Words /><label className="check"><input type="checkbox" checked={ok} onChange={(e) => set(e.target.checked)} />I have read this and I agree</label><div><Act className="main" disabled={!ok} run={async () => { await agree(); done(); }}>Continue</Act></div></section></main>;
}
export function AgreementCard() {
  const [a, set] = useState<Agreed | null>(null); useEffect(() => { void agreed().then(set); }, []);
  return <section className="card stack"><h2>Disclaimer</h2>{a && <p className="soft">You agreed on {new Date(a.at).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })}. This is remembered {window.desktop ? 'by this Windows app' : 'in this browser'}.</p>}<details><summary>Read it again</summary><Words /></details></section>;
}
export const Foot = () => <footer className="foot">© 2026 Suprasūtā · Built and managed by Narashiman Krishnamurthy - Free for personal, non-commercial use only · Version {__VERSION__}</footer>;
/** Nothing below it is drawn until the agreement has been given. */
export function Gate({ children }: { children: ReactNode }) {
  const [s, set] = useState<'?' | 'ask' | 'ok'>('?'); useEffect(() => { void agreed().catch(() => null).then((a) => set(a?.terms === TERMS ? 'ok' : 'ask')); }, []);
  return s === '?' ? null : s === 'ok' ? <>{children}</> : <><div className="shell bare"><Agreement done={() => set('ok')} /></div><Foot /></>;
}
