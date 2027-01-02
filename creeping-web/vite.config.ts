import { defineConfig } from 'vite';
const osShim = new URL('./src/os-shim.ts', import.meta.url).pathname;
const fsShim = new URL('./src/fs-shim.ts', import.meta.url).pathname;
export default defineConfig({
  resolve: {
    alias: {
      os: osShim,
      fs: fsShim,
      child_process: osShim,
      tmp: osShim,
      path: osShim,
      'readline-sync': osShim,
    },
  },
  base: './',
  build: { target: 'es2022' },
  server: { port: 5176, strictPort: true },
  preview: { port: 5176, strictPort: true },
});
