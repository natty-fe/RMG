import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The hero photo is the page's largest paint, but it is only found once the script has run:
// tell the browser about it from the HTML. (The single-file page has it inline already.)
function preloadHero() {
  const hero = (bundle, w) => Object.values(bundle).find((f) => f.type === 'asset' && f.originalFileNames?.some((n) => n.endsWith(`restaurant-seating-${w}.webp`)))
  return {
    name: 'rmg-preload-hero',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        const [small, large] = bundle ? [hero(bundle, 720), hero(bundle, 1440)] : []
        if (!small || !large) return html
        const imagesrcset = `/${small.fileName} 720w, /${large.fileName} 1440w`
        return [{ tag: 'link', attrs: { rel: 'preload', as: 'image', imagesrcset, imagesizes: '100vw', fetchpriority: 'high' }, injectTo: 'head' }]
      },
    },
  }
}

// The single-file page is opened on phones from disk: it carries each photo once, at phone width
const phoneWidthOnly = {
  name: 'rmg-phone-width-only',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source.endsWith('-1440.webp')) return this.resolve(source.replace(/-1440\.webp$/, '-720.webp'), importer, { skipSelf: true })
  },
}

// In development the registration form reaches this site's own server: npm run server
// The file mode makes html/marketing.html, built by rmg-frontend's `npm run build:files`
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'file' ? [viteSingleFile(), phoneWidthOnly] : [preloadHero()])],
  server: { port: 5180, proxy: { '/api': 'http://127.0.0.1:8787' } },
  ...(mode === 'file' && { base: './', build: { outDir: 'dist-file' } }),
}))
