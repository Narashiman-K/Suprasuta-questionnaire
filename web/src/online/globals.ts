// Names the server's code expects to find everywhere. This must be the first thing the worker loads.
import { Buffer } from 'buffer';
const B = Buffer as any, from = B.from.bind(Buffer), text = B.prototype.toString;
// This version of Buffer does not know "base64url", which the server uses for keys and tickets.
B.from = (v: unknown, e?: unknown, ...r: unknown[]) => (e === 'base64url' ? from(String(v).replaceAll('-', '+').replaceAll('_', '/'), 'base64') : from(v, e, ...r));
B.prototype.toString = function (e?: string, ...r: unknown[]) { return e === 'base64url' ? text.call(this, 'base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') : text.call(this, e, ...r); };
(globalThis as any).Buffer = Buffer; (globalThis as any).global = globalThis;
(globalThis as any).process = { env: { NODE_ENV: 'production', SQ_NO_OPEN: '1' }, platform: 'browser', versions: {}, argv: [], pid: 1, on() {}, cwd: () => '/', nextTick: (f: any, ...a: any[]) => queueMicrotask(() => f(...a)) };
(Number.prototype as any).unref = function () { return this; }; // timers are plain numbers here
