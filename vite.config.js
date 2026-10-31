import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:file` makes one HTML file that opens straight from disk
// In development, /odoo/... is forwarded to the local Odoo (odoo/docker-compose.yml), so the app and
// Odoo share one site and Odoo's session cookie just works. Production uses the same path on its
// web server.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'file' ? [viteSingleFile()] : [])],
  server: {
    proxy: {
      '/odoo': { target: 'http://127.0.0.1:8069', changeOrigin: true, rewrite: (path) => path.replace(/^\/odoo/, '') },
    },
  },
  ...(mode === 'file' && { base: './', build: { outDir: 'dist-file' } }),
}))
