import { rmSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';

rmSync('dist', { recursive: true, force: true });

const commun = { bundle: true, platform: 'node', target: 'node24', external: ['electron'], logLevel: 'warning' };
await esbuild({ ...commun, entryPoints: ['src/principal/main.ts'], outfile: 'dist/principal/main.js', format: 'esm' });
// Un preload en bac à sable doit être en CommonJS.
await esbuild({ ...commun, entryPoints: ['src/principal/preload.ts'], outfile: 'dist/principal/preload.cjs', format: 'cjs' });
await vite({
  configFile: false,
  root: 'src/interface',
  base: './',
  plugins: [react()],
  build: { outDir: '../../dist/interface', emptyOutDir: true },
  logLevel: 'warn',
});
