import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/* Stable binary asset directories under public/ — the map's ~50 MB of
 * tiles/markers/icons and the ~23 MB of collectible artwork. Vite's dev server
 * answers them with Cache-Control: no-cache, so every file costs a
 * revalidation round-trip and a re-decode; the hover warm-ups (map/preload.ts,
 * data/preload.ts) only pay off if the warmed responses are actually cacheable,
 * and the live site caches these behind a CDN for the same reason. Give them a
 * week of caching in dev to match production; the app's own modules stay
 * no-cache, so HMR keeps working. (Vite's static sender keeps response headers
 * the middleware already set, so this survives to the browser.)
 *
 * backend/src/app.js (STABLE_ASSET_DIRS) mirrors this list for production —
 * the two packages deploy separately, so neither can import the other's list;
 * test/cache-policy.test.ts pins the two in step instead. */
const STABLE_ASSET_PREFIXES = ['/botw/', '/hearts/', '/la/']

function cacheStaticAssets(): Plugin {
  const markAssets = (
    req: { url?: string },
    res: { setHeader: (name: string, value: string) => void },
    next: () => void
  ) => {
    const url = req.url
    if (url && STABLE_ASSET_PREFIXES.some((prefix) => url.startsWith(prefix))) {
      res.setHeader('Cache-Control', 'public, max-age=604800')
    }
    next()
  }
  return {
    name: 'cache-static-assets',
    configureServer(server) {
      server.middlewares.use(markAssets)
    },
    configurePreviewServer(server) {
      server.middlewares.use(markAssets)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cacheStaticAssets()],
  /* The footer's "last modified" stamp: when this bundle was built. A build
   * timestamp rather than a git date because .git never enters the Docker
   * build context (.dockerignore excludes it), so a git query would have to
   * fail inside the image build. */
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  // The backend (backend/, Express on :3000) owns the /api surface — auth and
  // progress. In dev the Vite server proxies those paths through, so the
  // frontend's same-origin fetch('/api/...') calls hit the real backend with
  // session cookies intact; no CORS anywhere. In production the backend
  // serves the built frontend itself (frontend/dist) from one origin.
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  preview: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})
