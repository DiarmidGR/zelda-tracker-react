import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
