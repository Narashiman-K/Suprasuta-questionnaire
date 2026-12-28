// The same files, asked for with promises.
import { Buffer } from 'buffer';
import path from 'node:path';
import * as fs from './fs.ts';
export const readFile = async (p: string, e?: any) => fs.readFileSync(p, e);
export const writeFile = async (p: string, d: unknown, o?: any) => fs.writeFileSync(p, d, o);
export const stat = async (p: string) => fs.statSync(p);
export const rm = async (p: string, o?: any) => fs.rmSync(p, o);
export const rename = async (a: string, b: string) => fs.renameSync(a, b);
export const copyFile = async (a: string, b: string) => fs.copyFileSync(a, b);
export async function cp(a: string, b: string, o?: any) { if (!fs.statSync(a).isDirectory()) return fs.copyFileSync(a, b); fs.mkdirSync(b, { recursive: true }); for (const n of fs.readdirSync(a)) await cp(path.join(a, n), path.join(b, n), o); }
export async function open(p: string) {
  const size = fs.statSync(p).size;
  return { async read(b: Uint8Array, off: number, len: number, pos: number) { let at = 0; const to = Math.min(size, pos + len); for await (const c of fs.createReadStream(p, { start: pos, end: to - 1 })) { b.set(c, off + at); at += c.length; } return { bytesRead: at, buffer: b }; }, async stat() { return fs.statSync(p); }, async readFile() { return fs.readFileSync(p) as Buffer; }, async close() {} };
}
export type FileHandle = Awaited<ReturnType<typeof open>>;
