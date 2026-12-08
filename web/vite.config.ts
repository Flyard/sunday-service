import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const DIST = path.resolve(import.meta.dirname, 'dist')

/** Inscrit dans dist/sw.js la liste des fichiers compilés et une version qui en dépend. */
function serviceWorker(): Plugin {
  return {
    name: 'tiona-service-worker',
    apply: 'build',
    closeBundle() {
      const assets = readdirSync(path.join(DIST, 'assets'))
        .sort()
        .map((f) => `assets/${f}`)
      const version = createHash('sha256').update(assets.join('\n')).digest('hex').slice(0, 10)
      const fichier = path.join(DIST, 'sw.js')
      const sw = readFileSync(fichier, 'utf8')
        .replace('__TIONA_VERSION__', version)
        .replace('/* __TIONA_ASSETS__ */ []', JSON.stringify(assets))
      writeFileSync(fichier, sw)
    },
  }
}

// En dev, /pdf/... est relayé vers serveur.py (python serveur.py, port 8000).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), serviceWorker()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  server: {
    host: true,
    proxy: { '/pdf': 'http://localhost:8000', '/api': 'http://localhost:8000' },
  },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
})
