import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// In development the registration form reaches this site's own server: npm run server
// The file mode makes html/marketing.html, built by rmg-frontend's `npm run build:files`
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'file' ? [viteSingleFile()] : [])],
  server: { port: 5180, proxy: { '/api': 'http://127.0.0.1:8787' } },
  ...(mode === 'file' && { base: './', build: { outDir: 'dist-file' } }),
}))
