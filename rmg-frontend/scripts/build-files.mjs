// Makes the four separate HTML files in ../html, each with its own pages, photos and fonts:
//   marketing.html  customer.html  qr-menu.html  staff.html
// They open from disk and work offline. Only staff.html holds anything about signing in as staff.
// Everything comes from assets/offline, never from a previous output, so a build can't inherit
// anything from the last one. Run from rmg-frontend: npm run build:files
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const OUT = resolve('../html')
const ASSETS = 'assets/offline'
const FONTS_CSS = join(ASSETS, 'fonts.css')
const VITE = 'node_modules/vite/bin/vite.js'
const MARKETING = resolve('../rmg-marketing')

function fail(message) {
  console.error(`build-files: ${message}`)
  process.exit(1)
}

function requireDir(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`missing directory ${dir}`)
}

// { id: 'data:image/webp;base64,...' } for every .webp in the folder, in a stable order
function loadPhotos(dir) {
  requireDir(dir)
  const files = readdirSync(dir).filter((f) => f.endsWith('.webp')).sort()
  if (!files.length) fail(`no .webp photos in ${dir}`)
  return Object.fromEntries(
    files.map((f) => [f.slice(0, -'.webp'.length), `data:image/webp;base64,${readFileSync(join(dir, f)).toString('base64')}`]),
  )
}

// fonts.css with each url(fonts/x.woff2) replaced by the file itself
function loadFontStyle() {
  if (!existsSync(FONTS_CSS)) fail(`missing file ${FONTS_CSS}`)
  requireDir(join(ASSETS, 'fonts'))
  const inlined = readFileSync(FONTS_CSS, 'utf8')
    .replace(/\/\*[\s\S]*?\*\/\s*/g, '')
    .replace(/url\(([^)]+\.woff2)\)/g, (_, path) => {
      const file = join(ASSETS, path)
      if (!existsSync(file)) fail(`${FONTS_CSS} points at missing file ${file}`)
      return `url(data:font/woff2;base64,${readFileSync(file).toString('base64')})`
    })
  if (!inlined.includes('data:font/woff2')) fail(`no fonts found in ${FONTS_CSS}`)
  return `<style>${inlined}</style>`
}

// The tags come from index.html, so they sit before the first <script>. Searching only that part
// keeps the bundle's own strings safe.
function dropHeadLinks(html, file) {
  const end = html.indexOf('<script')
  if (end < 0) fail(`${file} has no <script>`)
  const head = html.slice(0, end).replace(/\s*<link\b[^>]*>/g, (tag) => (/fonts\.(googleapis|gstatic)\.com|rel="(icon|apple-touch-icon)"/.test(tag) ? '' : tag))
  return head + html.slice(end)
}

function insertAt(html, index, text) {
  return html.slice(0, index) + text + html.slice(index)
}

function finish(file, photos, fontStyle) {
  let html = dropHeadLinks(readFileSync(file, 'utf8'), file)
  // After <title>, not straight after <head>: <meta charset> has to stay in the first 1024 bytes
  const title = html.indexOf('</title>')
  if (title < 0) fail(`${file} has no <title>`)
  html = insertAt(html, title + '</title>'.length, `\n    ${fontStyle}`)
  // Last match: the inlined bundle precedes it and could contain the same text. Inline module
  // scripts run after parsing, so the photos are defined before the app starts.
  const body = html.lastIndexOf('</body>')
  if (body < 0) fail(`${file} has no </body>`)
  html = insertAt(html, body, `<script>window.__GEBETA_PHOTOS=${JSON.stringify(photos)}</script>\n  `)
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) fail('a Google Fonts reference survived in the output')
  return html
}

function viteBuild(cwd, env) {
  const { status } = spawnSync(process.execPath, [VITE, 'build', '--mode', 'file', '--logLevel', 'warn'], { cwd, stdio: 'inherit', env: { ...process.env, ...env } })
  if (status !== 0) fail(`the build failed in ${cwd}`)
}

const photos = loadPhotos(join(ASSETS, 'photos-web'))
const marketingPhotos = loadPhotos(join(MARKETING, 'public/photos'))
const fontStyle = loadFontStyle()

const sites = [
  ['customer.html', 'dist-file/customer/index.html', photos, { RMG_SITE: 'customer' }, '.'],
  ['qr-menu.html', 'dist-file/qr/index.html', photos, { RMG_SITE: 'qr' }, '.'],
  ['staff.html', 'dist-file/staff/index.html', photos, { RMG_SITE: 'staff' }, '.'],
  ['marketing.html', join(MARKETING, 'dist-file/index.html'), marketingPhotos, {}, MARKETING],
]

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
for (const [name, built, images, env, cwd] of sites) {
  viteBuild(cwd, env)
  const html = finish(built, images, fontStyle)
  // The promise this build makes: nothing outside staff.html points at the staff area
  if (name !== 'staff.html' && (/staff sign|\/staff\/(apps|kitchen)|admin sign/i.test(html) || /\b(P-000\d|[KCMO]-[1-3]\d{3})\b/.test(html))) fail(`${name} mentions staff sign-in or staff IDs`)
  writeFileSync(join(OUT, name), html)
  console.log(`html/${name}: ${(statSync(join(OUT, name)).size / 1e6).toFixed(2)} MB`)
}
