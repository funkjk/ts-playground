import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? './',
  plugins: [tailwindcss(), svelte()],
  resolve: {
    alias: {
      $lib: path.resolve(rootDir, 'src/lib'),
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['esbuild-wasm', '@huggingface/transformers'],
  },
  test: {
    environment: 'jsdom',
    include: ['src/tests/**/*.test.ts'],
    globals: true,
  },
});
