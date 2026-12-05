// Dev server for the model check page. It serves the exported models from raw/export next to
// this repository (or from MODELS_DIR) and is never part of the app build.
// Run: npm run model-check (add -- --host to open it from a phone on the same network)
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  root: here('.'),
  publicDir: process.env.MODELS_DIR ?? here('../../../../raw/export'),
  cacheDir: here('../../../node_modules/.vite-model-check'),
  server: { port: 5174, strictPort: true },
})
