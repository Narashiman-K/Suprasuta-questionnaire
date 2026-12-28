// Just enough of node:stream: things that give pieces, things that change them, and things that take them.
type Taker = { write(d: any): unknown; end?(): unknown };
export async function pipeline(from: AsyncIterable<any>, ...rest: any[]) {
  const to = rest.pop() as Taker, by = rest as Transform[];
  for await (const c of from) { let x = [c]; for (const t of by) x = (await Promise.all(x.map((y) => t.pass(y)))).flat(); for (const y of x) await to.write(y); }
  await to.end?.();
}
export class Transform { #f: (c: any, e: any, cb: (e: Error | null, d?: any) => void) => void; constructor(o: { transform: Transform['pass'] extends never ? never : any }) { this.#f = o.transform; } pass(c: any): Promise<any[]> { return new Promise((ok, no) => this.#f(c, null, (e, d) => (e ? no(e) : ok(d === undefined ? [] : [d])))); } }
export const Readable = { fromWeb: (s: ReadableStream<Uint8Array>) => ({ async *[Symbol.asyncIterator]() { const r = s.getReader(); try { for (;;) { const { value, done } = await r.read(); if (done) return; yield value; } } finally { r.releaseLock(); } } }) };
