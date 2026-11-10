// Makes the five separate pages in ../html, which open from disk and work offline:
//   marketing.html  customer.html  qr-menu.html  staff.html  admin.html
//   css/     each page's styles, and fonts.css
//   js/      each page's script
//   fonts/   the font files
//   images/  the photos and icons (images/mobile: the phone-width copies)
// The pages never link to each other. Only staff.html and its own css/js hold anything about
// signing in as staff. Run from rmg-frontend: npm run build:files
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { loadEnv } from 'vite'

const OUT = resolve('../html')
const ASSETS = 'assets/offline'
const FONTS_CSS = join(ASSETS, 'fonts.css')
const VITE = 'node_modules/vite/bin/vite.js'
const MARKETING = resolve('../rmg-marketing')

function fail(message) {
  console.error(`build-files: ${message}`)
  process.exit(1)
}

// Every file under dir, as paths relative to it
function listFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
}

// Copies a file into html/. Two pages may share a file only if it is the same file.
function place(from, to) {
  const target = join(OUT, to)
  if (existsSync(target)) {
    if (!readFileSync(target).equals(readFileSync(from))) fail(`two pages make different files called ${to}`)
    return
  }
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(from, target)
}

// fonts.css goes to css/, its font files to fonts/
function placeFonts() {
  if (!existsSync(FONTS_CSS)) fail(`missing file ${FONTS_CSS}`)
  const css = readFileSync(FONTS_CSS, 'utf8').replace(/url\(fonts\/([^)]+\.woff2)\)/g, (_, file) => {
    const from = join(ASSETS, 'fonts', file)
    if (!existsSync(from)) fail(`${FONTS_CSS} points at missing file ${from}`)
    place(from, `fonts/${file}`)
    return `url(../fonts/${file})`
  })
  if (!css.includes('../fonts/')) fail(`no fonts found in ${FONTS_CSS}`)
  mkdirSync(join(OUT, 'css'), { recursive: true })
  writeFileSync(join(OUT, 'css/fonts.css'), css)
}

// The page as built, made to open from disk: a classic deferred script (module scripts don't load
// from file://), no crossorigin, the offline fonts instead of Google Fonts, and no icon links.
function finish(file) {
  let html = readFileSync(file, 'utf8')
  html = html.replace(/\s*<link\b[^>]*>/g, (tag) => (/fonts\.(googleapis|gstatic)\.com|rel="(icon|apple-touch-icon)"/.test(tag) ? '' : tag))
  html = html.replace(/\s*<!-- Fonts load without[^>]*-->/, '')
  html = html.replace(/<script type="module" crossorigin src=/g, '<script defer src=').replace(/<link rel="stylesheet" crossorigin href=/g, '<link rel="stylesheet" href=')
  if (/type="module"|crossorigin/.test(html)) fail(`${file} still has a module script or crossorigin`)
  if (!html.includes('</title>')) fail(`${file} has no <title>`)
  html = html.replace('</title>', '</title>\n    <link rel="stylesheet" href="./css/fonts.css" />')
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) fail('a Google Fonts reference survived in the output')
  return html
}

function viteBuild(cwd, env) {
  // The bundle remains an offline demo when opened from disk. When hosted on Vercel, these public
  // values turn the same QR and staff pages into the live Supabase app.
  const publicEnv = loadEnv('production', cwd, 'VITE_')
  const { status } = spawnSync(process.execPath, [VITE, 'build', '--mode', 'file', '--logLevel', 'warn'], { cwd, stdio: 'inherit', env: { ...publicEnv, ...process.env, ...env } })
  if (status !== 0) fail(`the build failed in ${cwd}`)
}

const sites = [
  ['customer', 'dist-file/customer', { RMG_SITE: 'customer' }, '.'],
  ['qr-menu', 'dist-file/qr', { RMG_SITE: 'qr' }, '.'],
  ['staff', 'dist-file/staff', { RMG_SITE: 'staff' }, '.'],
  ['admin', 'dist-file/admin', { RMG_SITE: 'admin' }, '.'],
  ['marketing', join(MARKETING, 'dist-file'), {}, MARKETING],
]

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
placeFonts()
for (const [name, dist, env, cwd] of sites) {
  rmSync(dist, { recursive: true, force: true })
  viteBuild(cwd, env)
  const html = finish(join(dist, 'index.html'))
  const own = [`js/${name}.js`, `css/${name}.css`]
  for (const file of own) if (!existsSync(join(dist, file))) fail(`${dist} has no ${file}`)
  // The promise this build makes: nothing outside staff's own files points at the staff area
  if (!['staff', 'admin'].includes(name)) {
    const text = html + own.map((file) => readFileSync(join(dist, file), 'utf8')).join('\n')
    if (/staff sign|\/staff\/(apps|kitchen)|admin sign/i.test(text) || /\b(P-000\d|[KCMO]-[1-3]\d{3}|B-5\d{3})\b/.test(text)) fail(`${name} mentions staff sign-in or staff IDs`)
  }
  for (const file of listFiles(dist)) if (file !== 'index.html') place(join(dist, file), file)
  writeFileSync(join(OUT, `${name}.html`), html)
  const size = [`${name}.html`, ...own].reduce((sum, file) => sum + statSync(join(OUT, file)).size, 0)
  console.log(`html/${name}.html + css + js: ${(size / 1e6).toFixed(2)} MB`)
}
const images = listFiles(join(OUT, 'images'))
console.log(`html/images: ${images.length} files, ${(images.reduce((sum, file) => sum + statSync(join(OUT, 'images', file)).size, 0) / 1e6).toFixed(2)} MB`)
