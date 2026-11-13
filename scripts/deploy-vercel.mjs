// Puts the five pages from html/ online as five separate Vercel projects, so the public sites hold
// none of the staff area's files. Run `npm run build:files` in rmg-frontend first, then:
//   node scripts/deploy-vercel.mjs            all five
//   node scripts/deploy-vercel.mjs customer   just one (customer, qr, staff, admin, marketing)
// Needs the Vercel CLI signed in (`npx vercel login`). Each folder name becomes the project name.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const HTML = resolve('html')
const OUT = resolve('.vercel-deploy')
const SITES = {
  customer: { page: 'customer', project: 'rmg-customer' },
  qr: { page: 'qr-menu', project: 'rmg-qr' },
  staff: { page: 'staff', project: 'rmg-staff' },
  admin: { page: 'admin', project: 'rmg-admin' },
  marketing: { page: 'marketing', project: 'rmg-marketing' },
}

const HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
]

const wanted = process.argv.slice(2)
for (const name of wanted) if (!SITES[name]) throw new Error(`unknown site ${name}; use ${Object.keys(SITES).join(', ')}`)

for (const [name, { page, project }] of Object.entries(SITES)) {
  if (wanted.length && !wanted.includes(name)) continue
  const own = [`${page}.html`, `css/${page}.css`, `js/${page}.js`]
  for (const file of own) if (!existsSync(join(HTML, file))) throw new Error(`html/${file} is missing; run npm run build:files in rmg-frontend`)

  const dir = join(OUT, project)
  // The existing staff project is configured with Root Directory `rmg-frontend`.
  // Keep its static deployment payload at that path so Vercel CLI can resolve it.
  const siteRoot = project === 'rmg-staff' ? join(dir, 'rmg-frontend') : dir
  // Keep .vercel (the link to the project) between runs; replace everything else
  if (existsSync(dir)) for (const entry of ['index.html', 'css', 'js', 'fonts', 'images', 'vercel.json', 'rmg-frontend']) rmSync(join(dir, entry), { recursive: true, force: true })
  mkdirSync(join(siteRoot, 'css'), { recursive: true })
  mkdirSync(join(siteRoot, 'js'), { recursive: true })
  const indexHtml = readFileSync(join(HTML, `${page}.html`), 'utf8').replace('<head>', '<head>\n    <base href="/" />')
  writeFileSync(join(siteRoot, 'index.html'), indexHtml)
  cpSync(join(HTML, `css/${page}.css`), join(siteRoot, `css/${page}.css`))
  cpSync(join(HTML, 'css/fonts.css'), join(siteRoot, 'css/fonts.css'))
  cpSync(join(HTML, `js/${page}.js`), join(siteRoot, `js/${page}.js`))
  cpSync(join(HTML, 'fonts'), join(siteRoot, 'fonts'), { recursive: true })
  cpSync(join(HTML, 'images'), join(siteRoot, 'images'), { recursive: true })
  // The staff site stays out of search engines
  const privateConsole = ['staff', 'admin'].includes(name) ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []
  writeFileSync(join(siteRoot, 'vercel.json'), JSON.stringify({
    rewrites: [{ source: '/(.*)', destination: '/index.html' }],
    headers: [{ source: '/(.*)', headers: [...HEADERS, ...privateConsole] }],
  }, null, 2))

  console.log(`\n== ${project} ==`)
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
  const { status } = spawnSync(npx, ['vercel', 'deploy', '--prod', '--yes'], { cwd: dir, stdio: 'inherit', shell: true })
  if (status !== 0) process.exit(status ?? 1)
}
