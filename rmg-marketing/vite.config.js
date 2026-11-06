import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The hero photo is the page's largest paint, but it is only found once the script has run:
// tell the browser about it from the HTML.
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

// The page opened from disk is mostly read on phones: it carries each photo once, at phone width
const phoneWidthOnly = {
  name: 'rmg-phone-width-only',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source.endsWith('-1440.webp')) return this.resolve(source.replace(/-1440\.webp$/, '-720.webp'), importer, { skipSelf: true })
  },
}

// Pages opened from disk can't load module scripts, so the page gets one classic script. Photos keep
// their names, so the page shares the images/ folder with the other three.
const fileBuild = {
  outDir: 'dist-file',
  assetsInlineLimit: 0,
  modulePreload: false,
  chunkSizeWarningLimit: 5000,
  cssCodeSplit: false,
  rolldownOptions: {
    // The lazy pages are inlined; the import.meta left in their loader is never read
    onLog: (level, log, handler) => log.code !== 'EMPTY_IMPORT_META' && handler(level, log),
    output: {
      format: 'iife',
      entryFileNames: 'js/marketing.js',
      assetFileNames: ({ names }) => {
        const file = names?.[0] ?? ''
        if (file.endsWith('.css')) return 'css/marketing.css'
        if (/\.(woff2?|ttf)$/.test(file)) return 'fonts/[name][extname]'
        return 'images/[name][extname]'
      },
    },
  },
}

// In development the registration form reaches this site's own server: npm run server
// The file mode makes html/marketing.html, built by rmg-frontend's `npm run build:files`
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'file' ? [phoneWidthOnly] : [preloadHero()])],
  server: { port: 5180, proxy: { '/api': 'http://127.0.0.1:8787' } },
  ...(mode === 'file' && { base: './', publicDir: false, experimental: { renderBuiltUrl: fileUrl }, build: fileBuild }),
}))

// Every page sits in html/ itself, so the script names its photos from there
function fileUrl(filename, { hostType }) {
  if (hostType === 'js') return `./${filename}`
}
