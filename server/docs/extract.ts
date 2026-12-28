// Reads a document into pages of text blocks. PDFs are read piece by piece from disk, so a 300 MB book does not have to fit in memory.
import { open, readFile, stat, type FileHandle } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

export type Block = { text: string; heading: boolean };
export type Outline = { title: string; level: number; page: number };
export type Reader = { pages: number; paged: boolean; outline: Outline[]; page(n: number): Promise<{ blocks: Block[]; images: boolean }>; close(): Promise<void> };
export class DocumentError extends Error {}

const clean = (s: string) => s.replace(/[\uE000-\uF8FF\u0000-\u0008\u000B-\u001F]/g, ' ').replace(/[\uFF21-\uFF3A\uFF41-\uFF5A\uFF40](?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();

export async function openDocument(file: string, kind: string): Promise<Reader> {
  try {
    if (kind === 'pdf') return await openPdf(file);
    if (kind === 'epub') return openEpub(await readFile(file));
    if (kind === 'docx') {
      const mammoth = (await import('mammoth')).default;
      const { value } = await mammoth.convertToHtml({ buffer: await readFile(file) }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) });
      return flow(htmlBlocks(value));
    }
    const text = (await readFile(file, 'utf8')).replace(/\r\n?/g, '\n');
    if (text.includes('\u0000')) throw new DocumentError('This does not look like a text file.');
    return flow(markdownBlocks(text));
  } catch (e) {
    if (e instanceof DocumentError) throw e;
    if (/password/i.test((e as Error).message)) throw new DocumentError('This file is password-protected. Remove the password and add it again.');
    throw new DocumentError('This file could not be read. It may be damaged or not really a ' + kind.toUpperCase() + ' file.');
  }
}

// Files without fixed pages are divided into "pages" of about 350 words, never splitting a paragraph; chapters come from headings.
const WORDS = 350;
function flow(blocks: (Block & { level?: number })[]): Reader {
  const pages: Block[][] = [[]];
  const outline: Outline[] = [];
  let n = 0;
  for (const b of blocks) {
    const w = b.text.split(' ').length;
    if (n && (n + w > WORDS || (b.heading && n > WORDS * 0.6))) { pages.push([]); n = 0; }
    if (b.heading) outline.push({ title: b.text.slice(0, 200), level: (b.level ?? 1) - 1, page: pages.length });
    pages.at(-1)!.push({ text: b.text, heading: b.heading });
    n += w;
  }
  if (!blocks.length) throw new DocumentError('No readable text was found in this file.');
  return { pages: pages.length, paged: false, outline, async page(i) { return { blocks: pages[i - 1] ?? [], images: false }; }, async close() {} };
}

export function markdownBlocks(md: string): (Block & { level?: number })[] {
  const out: (Block & { level?: number })[] = [];
  for (const chunk of md.replace(/^---\n[\s\S]*?\n---\n/, '').split(/\n\s*\n/)) {
    let buf: string[] = [];
    const flush = () => { const t = clean(buf.join(' ')); if (t) out.push({ text: t, heading: false }); buf = []; };
    for (const line of chunk.split('\n')) {
      const h = line.match(/^(#{1,6})\s+(.*)/);
      if (h) { flush(); out.push({ text: clean(h[2]), heading: true, level: h[1].length }); } else buf.push(line.replace(/^\s*([-*+>]|\d+[.)])\s+/, '• ').replace(/[*_`]{1,3}(\S[^*_`]*)[*_`]{1,3}/g, '$1'));
    }
    flush();
  }
  return out;
}
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…' };
const unent = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
});
export function htmlBlocks(html: string): (Block & { level?: number })[] {
  const out: (Block & { level?: number })[] = [];
  const body = html.replace(/<(script|style|head|nav)\b[\s\S]*?<\/\1>/gi, ' ');
  // Split at every block-level tag; the tag that opens a piece says whether it is a heading. Nothing is ever rendered or run.
  let level = 0, li = false;
  for (const part of body.split(/(<\/?(?:p|h[1-6]|li|div|section|article|blockquote|td|th|tr|table|ul|ol|pre|figcaption|body|br\s*\/?)\b[^>]*>)/i)) {
    const tag = part.match(/^<(\/?)(\w+)/);
    if (tag && /^<\/?(p|h[1-6]|li|div|section|article|blockquote|td|th|tr|table|ul|ol|pre|figcaption|body|br)\b/i.test(part)) {
      const h = tag[2].match(/^h([1-6])$/i);
      if (h) level = tag[1] ? 0 : Number(h[1]);
      if (/^li$/i.test(tag[2])) li = !tag[1];
      continue;
    }
    const t = clean(unent(part.replace(/<[^>]+>/g, '')));
    if (t) out.push(level ? { text: t, heading: true, level } : { text: li ? `• ${t}` : t, heading: false });
  }
  return out;
}

function openEpub(buf: Buffer): Reader {
  let total = 0;
  const zip = unzipSync(buf, { filter: (f) => {
    if (!/\.(x?html?|opf|xml)$/i.test(f.name)) return false;
    total += f.originalSize;
    if (total > 300e6) throw new DocumentError('This EPUB unpacks to an unreasonable size, so it was refused.');
    return true;
  } });
  const text = (n: string) => (zip[n] ? strFromU8(zip[n]) : '');
  const opf = text('META-INF/container.xml').match(/full-path="([^"]+)"/)?.[1];
  if (!opf || !zip[opf]) throw new DocumentError('This is not a valid EPUB file.');
  const src = text(opf), dir = path.posix.dirname(opf);
  const items = new Map<string, string>();
  for (const m of src.matchAll(/<(?:\w+:)?item\b[^>]*>/g)) { const id = m[0].match(/\bid="([^"]+)"/)?.[1], href = m[0].match(/\bhref="([^"]+)"/)?.[1]; if (id && href) items.set(id, href); }
  const blocks: (Block & { level?: number })[] = [];
  for (const m of src.matchAll(/<(?:\w+:)?itemref\b[^>]*\bidref="([^"]+)"/g)) {
    const href = items.get(m[1]);
    if (href) blocks.push(...htmlBlocks(text(path.posix.normalize(path.posix.join(dir, decodeURIComponent(href))))));
  }
  return flow(blocks);
}

async function openPdf(file: string): Promise<Reader> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const fh: FileHandle = await open(file, 'r');
  const size = (await stat(file)).size;
  const head = Buffer.alloc(1024);
  await fh.read(head, 0, 1024, 0);
  if (!head.includes('%PDF-')) { await fh.close(); throw new DocumentError('This is not really a PDF file.'); }
  class FileRange extends pdfjs.PDFDataRangeTransport {
    override requestDataRange(begin: number, end: number) {
      const b = new Uint8Array(end - begin);
      fh.read(b, 0, b.length, begin).then(() => this.onDataRange(begin, b)).catch(() => this.abort());
    }
  }
  // pdf.js insists on forward slashes, on Windows too.
  const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')).replaceAll('\\', '/');
  const task = (() => { try { return pdfjs.getDocument({ range: new FileRange(size, null), rangeChunkSize: 262_144, disableAutoFetch: true, disableStream: true, isEvalSupported: false, verbosity: 0,
    standardFontDataUrl: `${root}/standard_fonts/`, cMapUrl: `${root}/cmaps/`, cMapPacked: true } as any); } catch (e) { void fh.close(); throw e; } })();
  let pdf: Awaited<typeof task.promise>;
  try { pdf = await task.promise; } catch (e) { await fh.close(); throw e; }
  const outline: Outline[] = [];
  const walk = async (items: any[], level: number) => {
    for (const it of items ?? []) {
      if (outline.length >= 8000) return;
      const title = clean(it.title ?? '');
      try {
        const place = outline.length;
        const dest = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest;
        if (dest?.[0] && title) outline.push({ title, level, page: (typeof dest[0] === 'object' ? await pdf.getPageIndex(dest[0]) : Number(dest[0])) + 1 });
        // A bookmark that only groups others has no page of its own: it starts where its first child starts.
        if (outline.length === place && title && it.items?.length) {
          outline.push({ title, level, page: 0 }); await walk(it.items, level + 1);
          const first = outline[place + 1];
          if (first) outline[place] = { title: /^(list|group|section)$/i.test(title) ? `${first.title} and more` : title, level, page: first.page }; else outline.pop();
          continue;
        }
      } catch { /* a broken bookmark is skipped; its pages are still covered */ }
      await walk(it.items, level + 1);
    }
  };
  await walk((await pdf.getOutline().catch(() => null)) ?? [], 0);
  return {
    pages: pdf.numPages, paged: true, outline,
    async page(n) {
      const page = await pdf.getPage(n);
      const c = await page.getTextContent();
      const blocks = pdfBlocks(c.items as PdfItem[]);
      const words = blocks.reduce((s, b) => s + b.text.split(' ').length, 0);
      let images = false;
      if (words < 15) { const ops = await page.getOperatorList(); images = ops.fnArray.some((f: number) => f === pdfjs.OPS.paintImageXObject || f === pdfjs.OPS.paintInlineImageXObject); }
      page.cleanup();
      return { blocks, images };
    },
    async close() { await task.destroy(); await fh.close(); },
  };
}

export type PdfItem = { str?: string; transform?: number[]; width?: number; height?: number; hasEOL?: boolean };
// Rebuilds paragraphs from positioned text: items form lines, and lines form a paragraph until the gap, size or bullet says otherwise.
export function pdfBlocks(items: PdfItem[]): Block[] {
  type Line = { y: number; x: number; end: number; size: number; text: string };
  const lines: Line[] = [];
  for (const it of items) {
    if (!it.str || !it.transform) continue;
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10, x = it.transform[4], y = it.transform[5];
    if (!it.str.trim()) { const l = lines.at(-1); if (l && Math.abs(l.y - y) < size * 0.5) l.text += ' '; continue; }
    const l = lines.at(-1);
    if (l && Math.abs(l.y - y) < Math.max(2, l.size * 0.4) && x >= l.end - l.size) {
      l.text += (x - l.end > l.size * 0.2 && !l.text.endsWith(' ') ? ' ' : '') + it.str; l.end = x + (it.width ?? 0); l.size = Math.max(l.size, size);
    } else lines.push({ y, x, end: x + (it.width ?? 0), size, text: it.str });
  }
  if (!lines.length) return [];
  const weight = new Map<number, number>();
  for (const l of lines) weight.set(Math.round(l.size), (weight.get(Math.round(l.size)) ?? 0) + l.text.length);
  const body = [...weight].sort((a, b) => b[1] - a[1])[0][0];
  // Some PDFs draw headings last. If the page has no side-by-side columns, reading order is simply top to bottom.
  const columns = lines.some((a, i) => lines.some((b, j) => j > i && Math.abs(a.y - b.y) < a.size * 0.4 && Math.min(a.end - a.x, b.end - b.x) > 100));
  if (!columns) lines.sort((a, b) => b.y - a.y || a.x - b.x);
  // Line spacing varies between books, so measure it: the tightest spacing that repeats after a line that nearly fills the column.
  const right = Math.max(...lines.map((l) => l.end)), left = Math.min(...lines.map((l) => l.x));
  const gaps = lines.slice(1).map((l, i) => ({ g: lines[i].y - l.y, full: lines[i].end - left > (right - left) * 0.75, same: Math.abs(lines[i].size - l.size) < 0.5 }))
    .filter((v) => v.full && v.same && v.g > 0 && v.g < body * 2.6).map((v) => v.g).sort((a, b) => a - b);
  const pitch = gaps.length ? Math.max(gaps[Math.floor(gaps.length * 0.25)], body) : body * 1.35;
  const out: (Block & { last: Line; lines: number })[] = [];
  for (const l of lines) {
    const text = clean(l.text);
    if (!text) continue;
    const heading = l.size > body * 1.15 && text.length < 160;
    const p = out.at(-1), gap = p ? p.last.y - l.y : 0;
    const bullet = /^([•▪◦‣·●○■]|\d+[.)])\s*/.test(text);
    if (p && p.heading === heading && !bullet && gap > 0 && gap < pitch * (heading ? 1.9 : 1.2) && Math.abs(l.size - p.last.size) < 1.5) {
      p.text = p.text.endsWith('-') && /^[a-z]/.test(text) && !/\s-$/.test(p.text) ? p.text + text : `${p.text} ${text}`; p.last = l; p.lines++;
    } else out.push({ text, heading, last: l, lines: 1 });
  }
  return out.map(({ text, heading }) => ({ text, heading }));
}

// Decides what each block is. Nothing is dropped: whatever cannot be assessed is kept and labelled with the reason.
export type Unit = { heading: string; text: string; state: 'ready' | 'not_assessable'; reason: string | null };
export function toUnits(blocks: Block[], startHeading = ''): { units: Unit[]; heading: string } {
  const units: Unit[] = [];
  let heading = startHeading;
  const lead: { i: number } = { i: -1 };
  for (const b of blocks) {
    if (b.heading) { heading = b.text; lead.i = -1; continue; }
    const words = b.text.split(/\s+/).length;
    const nav = /^(next steps?|see also|related (articles|content|links)|in this article|table of contents|contents)$/i.test(heading);
    const sentence = /[.!?:;]["”’)]?(\s|$)/.test(b.text) && words >= 6;
    const prev = lead.i >= 0 ? units[lead.i] : null;
    // List items belong to the sentence that introduces them; on their own they make no sense as something to learn.
    const item = /^[•▪◦‣·●○■]/.test(b.text);
    if (prev && prev.state === 'ready' && !nav && (/[:]$/.test(prev.text) || item || (units.length - 1 === lead.i && /:\s*$|• /.test(prev.text) && words < 60)) && prev.text.length + b.text.length < 1800) {
      prev.text += `\n${item ? b.text : `• ${b.text}`}`; continue;
    }
    if (/^(last updated on|\d{1,2}\/\d{1,2}\/\d{4}$)/i.test(b.text) || /^(page )?\d+( of \d+)?$/i.test(b.text)) units.push({ heading, text: b.text, state: 'not_assessable', reason: 'Page furniture' });
    else if (nav) units.push({ heading, text: b.text, state: 'not_assessable', reason: 'Links to other pages' });
    else if (!sentence) units.push({ heading, text: b.text, state: 'not_assessable', reason: words < 12 ? 'Link, label or menu entry' : 'No complete statement' });
    else { units.push({ heading, text: b.text, state: 'ready', reason: null }); lead.i = units.length - 1; }
  }
  return { units, heading };
}
