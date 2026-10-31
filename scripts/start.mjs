// Runs every landing page in the browser with no backend: `npm start` from this folder.
// The restaurant app runs as its in-browser demo, whatever .env.local says. The marketing site runs
// with its own small server, so its registration form works.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const VITE = 'node_modules/vite/bin/vite.js'
const JOBS = [
  ['rmg-frontend', [VITE, '--port', '5173', '--strictPort'], { VITE_BACKEND: 'demo' }],
  ['rmg-marketing', [VITE, '--port', '5180', '--strictPort'], {}],
  ['rmg-marketing', ['server/server.mjs'], {}],
]

for (const dir of ['rmg-frontend', 'rmg-marketing']) {
  if (existsSync(join(ROOT, dir, 'node_modules'))) continue
  console.log(`Installing ${dir}...`)
  spawnSync('npm', ['install'], { cwd: join(ROOT, dir), stdio: 'inherit', shell: true })
}

const running = JOBS.map(([dir, args, env]) => {
  const child = spawn(process.execPath, args, { cwd: join(ROOT, dir), env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] })
  // One stopping means a page would be down, so stop them all and say so
  child.on('exit', (code) => {
    if (code) console.error(`${dir} stopped (${args.join(' ')}). Is that port already in use?`)
    running.forEach((c) => c.kill())
    process.exitCode = code ?? 0
  })
  return child
})
process.on('SIGINT', () => running.forEach((c) => c.kill()))

console.log(`
RMG is running. Open:

  Marketing   http://localhost:5180
  Customer    http://localhost:5173
  QR menu     http://localhost:5173/scan
  Staff       http://localhost:5173/staff

Press Ctrl+C to stop.
`)
