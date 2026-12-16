import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/* The map's tiles/markers/icons are ~50 MB of stable binaries under
 * public/botw. Vite's dev server answers them with Cache-Control: no-cache,
 * so every tile a zoom touch needs costs a revalidation round-trip and a
 * re-decode — the live map (30-day cache + CDN edge) feels instantly
 * responsive for the same reason. Give the map's assets a week of caching
 * in dev too; the app's own modules stay no-cache, so HMR keeps working.
 * (Vite's static sender keeps response headers the middleware already set,
 * so this survives to the browser.) */
function cacheMapAssets(): Plugin {
  const markAssets = (
    req: { url?: string },
    res: { setHeader: (name: string, value: string) => void },
    next: () => void
  ) => {
    if (req.url?.startsWith('/botw/')) {
      res.setHeader('Cache-Control', 'public, max-age=604800')
    }
    next()
  }
  return {
    name: 'cache-map-assets',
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
  plugins: [react(), cacheMapAssets()],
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
