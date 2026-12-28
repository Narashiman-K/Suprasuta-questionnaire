// The line between this server and the Windows app's window. It exists only when the Windows app started the server.
import { timingSafeEqual } from 'node:crypto';
import { sha } from './secrets.ts';

export interface Desktop {
  /** Where the learner chose to keep everything. */
  home: string;
  /** Only the app's own window knows this, so no web page or other program can use the server. */
  ours(given: unknown): boolean;
  tell(type: string, data?: unknown): void;
  ask<T>(type: string): Promise<T>;
  onStop(f: () => void): void;
}
type Port = { on(e: 'message', f: (m: { data: any }) => void): void; postMessage(m: unknown): void };

export async function desktop(port: Port | undefined = (process as any).parentPort): Promise<Desktop | null> {
  if (!port) return null;
  Object.defineProperty(process, 'type', { value: 'browser', configurable: true }); // pdf.js otherwise takes this helper program for a web page and cannot read files
  const waiting = new Map<number, (v: any) => void>(); let n = 0, stop = () => {};
  const first = await new Promise<{ home: string; secret: string }>((ok) => {
    port.on('message', ({ data: m }) => { if (m?.type === 'begin') ok(m); else if (m?.type === 'answer') { waiting.get(m.id)?.(m.value); waiting.delete(m.id); } else if (m?.type === 'stop') stop(); });
    port.postMessage({ type: 'hello' });
  });
  const want = Buffer.from(sha(first.secret));
  return {
    home: first.home,
    ours: (g) => typeof g === 'string' && timingSafeEqual(Buffer.from(sha(g)), want),
    tell: (type, data) => port.postMessage({ type, data }),
    ask: (type) => new Promise((ok) => { waiting.set(++n, ok); port.postMessage({ type, id: n }); }),
    onStop: (f) => { stop = f; },
  };
}
