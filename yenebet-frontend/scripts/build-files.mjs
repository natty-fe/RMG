// Makes the two all-in-one files from the fresh single-file build (dist-file/index.html):
//   demo/Yenebet.html     the app, photos (photos-web) and embedded fonts; works offline
//   demo/Yenebet-mobile.html  the app and small photos (photos-mobile); phones use their own fonts
// Everything comes from assets/offline, never from a previous output, so a build can't inherit
// anything from the last one. Run from the repo root: node scripts/build-files.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const APP = 'dist-file/index.html'
const ASSETS = 'assets/offline'
const FONTS_CSS = join(ASSETS, 'fonts.css')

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
function dropFontLinks(html) {
  const end = html.indexOf('<script')
  if (end < 0) fail(`${APP} has no <script>`)
  const head = html.slice(0, end).replace(/\s*<link\b[^>]*>/g, (tag) => (/fonts\.(googleapis|gstatic)\.com/.test(tag) ? '' : tag))
  return head + html.slice(end)
}

function insertAt(html, index, text) {
  return html.slice(0, index) + text + html.slice(index)
}

function build(app, photos, fontStyle) {
  let html = dropFontLinks(app)
  if (fontStyle) {
    // After <title>, not straight after <head>: <meta charset> has to stay in the first 1024 bytes
    const title = html.indexOf('</title>')
    if (title < 0) fail(`${APP} has no <title>`)
    html = insertAt(html, title + '</title>'.length, `\n    ${fontStyle}`)
  }
  // Last match: the inlined bundle precedes it and could contain the same text. Inline module
  // scripts run after parsing, so the photos are defined before the app starts.
  const body = html.lastIndexOf('</body>')
  if (body < 0) fail(`${APP} has no </body>`)
  html = insertAt(html, body, `<script>window.__GEBETA_PHOTOS=${JSON.stringify(photos)}</script>\n  `)
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) fail('a Google Fonts reference survived in the output')
  return html
}

if (!existsSync(APP)) fail(`missing ${APP}; run "vite build --mode file" first`)
const app = readFileSync(APP, 'utf8')

const web = loadPhotos(join(ASSETS, 'photos-web'))
const mobile = loadPhotos(join(ASSETS, 'photos-mobile'))
const webIds = Object.keys(web).join()
if (webIds !== Object.keys(mobile).join()) fail('photos-web and photos-mobile hold different photos')
const fontStyle = loadFontStyle()

const outputs = [
  ['demo/Yenebet.html', build(app, web, fontStyle)],
  ['demo/Yenebet-mobile.html', build(app, mobile, null)],
]
for (const [file, html] of outputs) {
  mkdirSync('demo', { recursive: true })
  writeFileSync(file, html)
  console.log(`${file}: ${(statSync(file).size / 1e6).toFixed(2)} MB (${Object.keys(web).length} photos)`)
}
