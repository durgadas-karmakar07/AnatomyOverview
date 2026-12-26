import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Names the small files of every page, so the offline worker can save them (lib/offline.js). */
const pageList = {
  name: 'page-list',
  apply: 'build',
  generateBundle(options, bundle) {
    const small = Object.values(bundle).filter(
      ({ type, code }) => type === 'chunk' && code.length < 130_000,
    )
    const source = JSON.stringify(small.map(({ fileName }) => `/${fileName}`))
    this.emitFile({ type: 'asset', fileName: 'pages.json', source })
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pageList],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{js,jsx}'],
  },
})
