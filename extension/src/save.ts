// Takes the readable text out of the page in front of you. It runs in that page only, and only when you ask for it.
import { hand } from './link.ts';
export type Read = { title: string; text: string; host: string };
/** Runs inside the page, so it may use nothing from outside itself. */
export function read(selection: boolean): Read {
  const words = (s: string | null | undefined) => (s ?? '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim(), host = location.hostname.replace(/^www\./, ''), title = words(document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content || document.title || document.querySelector('h1')?.textContent || host).replace(/\s+/g, ' ').slice(0, 150);
  if (selection) return { title, host, text: words(getSelection()?.toString()) };
  const SKIP = 'nav,aside,footer,form,script,style,noscript,template,svg,button,select,dialog,body > header,[hidden],[aria-hidden="true"],[role="navigation"],[role="banner"],[role="complementary"],[role="contentinfo"],[role="dialog"],[role="search"]', BLOCK = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,tr,dt,dd,figcaption';
  const long = (e: Element) => [...e.querySelectorAll('p,li,pre')].reduce((n, p) => n + (p.textContent?.length ?? 0), 0), all = long(document.body), best = [...document.querySelectorAll('article,main,[role="main"]')].map((e) => ({ e, n: long(e) })).sort((a, b) => b.n - a.n)[0], from = best && best.n > all * 0.4 ? best.e : document.body, out: string[] = [];
  for (const e of from.querySelectorAll<HTMLElement>(BLOCK)) {
    if (e.closest(SKIP) || !e.getClientRects().length || (e.tagName !== 'TR' && e.closest('tr')) || getComputedStyle(e).visibility === 'hidden') continue;
    const inner = e.tagName !== 'TR' && e.querySelector(BLOCK), t = e.tagName === 'TR' ? [...e.children].map((c) => words((c as HTMLElement).innerText).replace(/\n/g, ' ')).join(' | ') : inner ? words([...e.childNodes].filter((c) => c.nodeType === 3 || (c.nodeType === 1 && !(c as Element).matches(BLOCK + ',ul,ol,div,section') && !(c as Element).querySelector(BLOCK))).map((c) => c.textContent).join('')) : e.tagName === 'PRE' ? (e.textContent ?? '').trim() : words(e.innerText);
    if (t.replace(/[\s|]/g, '').length < 2) continue; out.push(/^H\d$/.test(e.tagName) ? `${'#'.repeat(Number(e.tagName[1]))} ${t.replace(/\n/g, ' ')}` : e.tagName === 'LI' ? `- ${t}` : t);
  }
  let text = ''; out.forEach((t, i) => { if (out[i - 1] !== t) text += (i ? (t.startsWith('- ') && out[i - 1].startsWith('- ') ? '\n' : '\n\n') : '') + t; }); // some pages say the same thing twice, once for small screens
  const plain = words((from as HTMLElement).innerText); if (text.length < plain.length * 0.3) text = plain; return { title, host, text: text.slice(0, 1_400_000) };
}
/** Saves the page, or the selected part of it, and says what happened in one sentence. */
export async function save(tab: number, selection: boolean): Promise<string> {
  let r: Read | undefined; try { r = (await chrome.scripting.executeScript({ target: { tabId: tab }, func: read, args: [selection] }))[0]?.result; } catch { throw new Error('This page cannot be read. The browser’s own pages, its store and PDF files are closed to extensions. A PDF can be downloaded and added in the app.'); }
  if (!r || r.text.length < 200) throw new Error(selection ? 'Please select a little more: at least a few sentences.' : 'There is too little text on this page to learn from. If it is a PDF, download it and add it in the app.');
  const title = `${r.title} (${r.host}${selection ? ', selected part' : ''})`, w = r.text.split(/\s+/).length.toLocaleString('en-GB'), h = await hand({ kind: 'page', title, text: r.text });
  return h.there ? h.note || `Saved to your library: “${r.title}”, ${w} words.` : h.why || `Kept: “${r.title}”, ${w} words. It goes to your library as soon as the app is open.`;
}
