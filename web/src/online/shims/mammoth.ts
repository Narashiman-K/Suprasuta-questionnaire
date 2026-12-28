// @ts-expect-error: the browser build has no types of its own
import real from 'mammoth/mammoth.browser.js';
const m = real as any;
export default { images: m.images, convertToHtml: ({ buffer: b }: { buffer: Uint8Array }, o: unknown) => m.convertToHtml({ arrayBuffer: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }, o) };
