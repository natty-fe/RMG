import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// `npm run build:files` makes the four separate HTML pages that open straight from disk, with their
// styles, scripts, fonts and photos in css/, js/, fonts/ and images/. RMG_SITE says which area this
// build is for; only that area's pages go into its page and script.
const TITLES = {
  customer: 'RMG — Order food from restaurants near you',
  qr: 'RMG — Order from your table',
  staff: 'RMG — Staff sign-in',
}

function siteFile(site) {
  return [
    {
      name: 'rmg-site-entry',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html
            .replace('/src/main.jsx', `/src/sites/${site}.jsx`)
            .replaceAll('RMG — Order food from restaurants near you', TITLES[site])
            .replace(/\s*<link rel="manifest"[^>]*>/, ''),
      },
    },
    // The public files carry none of the staff or admin wording
    site !== 'staff' && {
      name: 'rmg-public-strings',
      enforce: 'pre',
      transform(code, id) {
        if (/lib[\\/]i18n(-om)?\.jsx?$/.test(id)) return code.replace(/^\s*(staff|adm|roles)_\w*: .*\r?\n/gm, '').replace(/\bfooter_staff: '[^'\n]*',[ \t]*/g, '')
      },
    },
  ].filter(Boolean)
}

// Leaflet's stylesheet asks for its own PNG images: hand it the WebP copies in src/assets/leaflet
const leafletWebp = {
  name: 'rmg-leaflet-webp',
  enforce: 'pre',
  transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('leaflet/dist/leaflet.css')) return code.replace(/url\(images\/([\w-]+)\.png\)/g, 'url(/src/assets/leaflet/$1.webp)')
  },
}

// In development, /odoo/... is forwarded to the local Odoo (rmg-backend/docker-compose.yml), so the app and
// Odoo share one site and Odoo's session cookie just works. Production uses the same path on its
// web server.
// GEBETA_ODOO points the proxy at another Odoo, such as the test one on port 8169.
export default defineConfig(({ mode }) => {
  const site = process.env.RMG_SITE
  return {
    test: { environment: 'jsdom' },
    plugins: [react(), tailwindcss(), leafletWebp, ...(mode === 'file' ? siteFile(site) : [])],
    // False only in the customer and QR files, which must carry nothing about the staff area
    define: { __STAFF_AREA__: JSON.stringify(mode !== 'file' || site === 'staff') },
    server: {
      proxy: {
        '/odoo': { target: process.env.GEBETA_ODOO ?? 'http://127.0.0.1:8069', changeOrigin: true, rewrite: (path) => path.replace(/^\/odoo/, '') },
      },
    },
    // The service worker and app manifest only make sense on a server
    ...(mode === 'file' && { base: './', publicDir: false, experimental: { renderBuiltUrl: fileUrl }, build: fileBuild(site, { customer: 'customer', qr: 'qr-menu', staff: 'staff' }[site]) }),
  }
})

// Pages opened from disk can't load module scripts, so each page gets one classic script. Photos keep
// their names, so the four pages share one images/ folder.
function fileBuild(site, name) {
  return {
    outDir: `dist-file/${site}`,
    assetsInlineLimit: 0,
    modulePreload: false,
    chunkSizeWarningLimit: 5000,
    cssCodeSplit: false,
    rolldownOptions: {
      // The lazy pages are inlined; the import.meta left in their loader is never read
      onLog: (level, log, handler) => log.code !== 'EMPTY_IMPORT_META' && handler(level, log),
      output: {
        format: 'iife',
        entryFileNames: `js/${name}.js`,
        assetFileNames: ({ names, originalFileNames }) => {
          const file = names?.[0] ?? ''
          if (file.endsWith('.css')) return `css/${name}.css`
          if (/\.(woff2?|ttf)$/.test(file)) return 'fonts/[name][extname]'
          return originalFileNames?.some((n) => n.includes('photos-mobile')) ? 'images/mobile/[name][extname]' : 'images/[name][extname]'
        },
      },
    },
  }
}

// Every page sits in html/ itself, so the script names its photos from there
function fileUrl(filename, { hostType }) {
  if (hostType === 'js') return `./${filename}`
}
