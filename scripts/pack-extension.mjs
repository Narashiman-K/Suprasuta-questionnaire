// Makes the folder to load by hand and the zip for the stores. Run after npm run build:extension.
import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
const root = path.resolve(import.meta.dirname, '..'), from = path.join(root, 'dist-extension'), m = JSON.parse(readFileSync(path.join(from, 'manifest.json'), 'utf8')), out = path.join(root, 'release'), folder = path.join(out, 'Browser extension');
if (m.externally_connectable.matches.length !== 1 || !m.externally_connectable.matches[0].startsWith('https://')) throw new Error('This is a test build. Run npm run build:extension first.');
if (m.name.length > 75 || m.description.length > 132) throw new Error('The name or description is too long for the stores.');
const files = (d, r = '') => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name), `${r}${e.name}/`) : [`${r}${e.name}`])).sort(), all = files(from); if (all.some((f) => /\.(map|ts|tsx)$/.test(f))) throw new Error('Source files are in the build.');
for (const f of all.filter((x) => /\.(js|html|css|json)$/.test(x))) if (/gsk_[A-Za-z0-9]{20}|AIza[\w-]{30}|GOCSPX-|PRIVATE KEY/.test(readFileSync(path.join(from, f), 'utf8'))) throw new Error('Something secret is in ' + f);
if (m.host_permissions) throw new Error('This is a test build. Run npm run build:extension first.');
mkdirSync(folder, { recursive: true }); cpSync(from, folder, { recursive: true });
const parts = [], table = []; let at = 0; for (const f of all) { const { key: _, ...clean } = m, raw = f === 'manifest.json' ? Buffer.from(JSON.stringify(clean, null, 2)) : readFileSync(path.join(from, f)), z = deflateRawSync(raw, { level: 9 }), n = Buffer.from(f), h = Buffer.alloc(30), c = Buffer.alloc(46), crc = crc32(raw); // the stores refuse the key, they give their own
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x5c21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); h.copy(c, 8, 6, 28); c.writeUInt32LE(at, 42); parts.push(h, n, z); table.push(c, n); at += 30 + n.length + z.length; }
const end = Buffer.alloc(22), dir = Buffer.concat(table); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(all.length, 8); end.writeUInt16LE(all.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); const zip = path.join(out, `suprasuta-focus-and-learn-${m.version_name}.zip`); writeFileSync(zip, Buffer.concat([...parts, dir, end])); console.log(`${all.length} files, ${(statSync(zip).size / 1e6).toFixed(1)} MB: ${zip}`);
