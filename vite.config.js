import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

/*
 * Two apps, one site:
 *   /       the LWN website (index.html, src/)
 *   /core/  LWN Core, the company's management platform (core/index.html,
 *           core/src/), with its API under /api (core/server, api/index.js)
 * Each page loads only its own code and styles.
 */

// Any page address inside /core (not a file) opens LWN Core, as the
// rewrites in vercel.json do in production. /core/app/control is the
// exception: LWN Control (the old lwncontrol, public/almoxarife) is a page
// of its own, outside React.
const coreFallback = (req, _res, next) => {
  const [pathname] = req.url.split('?')
  const isPage = (pathname === '/core' || pathname.startsWith('/core/')) && !path.extname(pathname)
  const isControl = pathname === '/core/app/control' || pathname.startsWith('/core/app/control/')
  // the form a client opens from the link (/core/pesquisa/<token>): a page of
  // its own, without the platform (core/pesquisa.html)
  const isSurvey = pathname.startsWith('/core/pesquisa/')
  // the public tracking of a job by its process number (/core/rastreio)
  const isTracking = pathname === '/core/rastreio' || pathname.startsWith('/core/rastreio/')
  if (isPage && req.headers.accept?.includes('text/html')) {
    req.url = isControl
      ? '/almoxarife/almoxarife.html'
      : isSurvey
        ? '/core/pesquisa.html'
        : isTracking
          ? '/core/rastreio.html'
          : '/core/index.html'
  }
  next()
}

const coreApp = {
  name: 'lwn-core-app',
  configureServer(server) {
    server.middlewares.use(coreFallback)
  },
  configurePreviewServer(server) {
    server.middlewares.use(coreFallback)
  },
}

// The phone app (mobile/) works offline: its service worker
// (public/core/sw.js) keeps every file of LWN Core on the device. This
// writes the list of those files (core/telas.json) on each build: the
// entry and everything it loads, now or later (the lazy pages too).
const offlineList = {
  name: 'lwn-core-offline-list',
  apply: 'build',
  generateBundle(_options, bundle) {
    const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry && c.name === 'core')
    if (!entry) return
    const files = new Set()
    const visit = (fileName) => {
      if (!fileName || files.has(fileName)) return
      const item = bundle[fileName]
      if (!item) return
      files.add(fileName)
      if (item.type !== 'chunk') return
      for (const next of [...item.imports, ...item.dynamicImports]) visit(next)
      for (const extra of [...(item.viteMetadata?.importedCss ?? []), ...(item.viteMetadata?.importedAssets ?? [])]) visit(extra)
    }
    visit(entry.fileName)
    this.emitFile({
      type: 'asset',
      fileName: 'core/telas.json',
      source: JSON.stringify({ arquivos: [...files].map((f) => `/${f}`).sort() }),
    })
  },
}

// The LWN Core API runs locally on port 3001 (npm run api:dev).
const api = { '/api': { target: 'http://localhost:3001', changeOrigin: true } }

export default defineConfig({
  plugins: [react(), coreApp, offlineList],
  resolve: {
    alias: {
      // the LWN Core code imports its own files as '@/...'
      '@': path.resolve(import.meta.dirname, 'core/src'),
    },
  },
  server: {
    port: 3000,
    open: true,
    proxy: api,
  },
  preview: {
    proxy: api,
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, 'index.html'),
        core: path.resolve(import.meta.dirname, 'core/index.html'),
        pesquisa: path.resolve(import.meta.dirname, 'core/pesquisa.html'),
        rastreio: path.resolve(import.meta.dirname, 'core/rastreio.html'),
      },
    },
  },
  publicDir: 'public',
  assetsInclude: ['**/*.png', '**/*.jpg', '**/*.jpeg', '**/*.webp']
})
