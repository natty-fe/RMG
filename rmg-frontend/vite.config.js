import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:files` makes the four separate HTML files that open straight from disk. RMG_SITE says
// which area this build is for; only that area's pages go into the file.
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

// In development, /odoo/... is forwarded to the local Odoo (rmg-backend/docker-compose.yml), so the app and
// Odoo share one site and Odoo's session cookie just works. Production uses the same path on its
// web server.
// GEBETA_ODOO points the proxy at another Odoo, such as the test one on port 8169.
export default defineConfig(({ mode }) => {
  const site = process.env.RMG_SITE
  return {
    test: { environment: 'jsdom' },
    plugins: [react(), tailwindcss(), ...(mode === 'file' ? [viteSingleFile(), ...siteFile(site)] : [])],
    // False only in the customer and QR files, which must carry nothing about the staff area
    define: { __STAFF_AREA__: JSON.stringify(mode !== 'file' || site === 'staff') },
    server: {
      proxy: {
        '/odoo': { target: process.env.GEBETA_ODOO ?? 'http://127.0.0.1:8069', changeOrigin: true, rewrite: (path) => path.replace(/^\/odoo/, '') },
      },
    },
    ...(mode === 'file' && { base: './', build: { outDir: `dist-file/${site}` } }),
  }
})
