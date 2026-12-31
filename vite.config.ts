import path from 'node:path';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
export default defineConfig({ root: 'web', resolve: { alias: [{ find: /^\.\/online\/place\.tsx$/, replacement: path.join(import.meta.dirname, 'web/src/online/none.tsx') }] }, define: { __ONLINE__: 'false', __EXTENSION__: 'false', __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) }, plugins: [react()], build: { outDir: 'dist', emptyOutDir: true }, server: { proxy: { '/api': 'http://localhost:4780' } } });
