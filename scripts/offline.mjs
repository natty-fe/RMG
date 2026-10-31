// Makes the two all-in-one files from the fresh single-file build (dist-file/index.html):
//   Gebeta-preview.html  the app alone (photos load from the internet)
//   Gebeta.com.html      the app plus its photos, so it also works offline
// The photos are kept from the existing Gebeta.com.html (window.__GEBETA_PHOTOS), so they
// don't have to be downloaded again on every build.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const app = readFileSync('dist-file/index.html', 'utf8')
writeFileSync('Gebeta-preview.html', app)

const offline = 'Gebeta.com.html'
if (!existsSync(offline)) {
  console.log('Gebeta-preview.html written; no Gebeta.com.html to take photos from, skipped it')
  process.exit(0)
}
const old = readFileSync(offline, 'utf8')
const start = old.indexOf('<script>window.__GEBETA_PHOTOS')
if (start < 0) {
  console.error(`${offline} has no photo block; left unchanged`)
  process.exit(1)
}
const photos = old.slice(start, old.indexOf('</script>', start) + '</script>'.length)
// The embedded fonts (a <style> of @font-face rules with the font files inside) come along too
const font = old.indexOf('data:font/')
const fonts = font < 0 ? '' : old.slice(old.lastIndexOf('<style', font), old.indexOf('</style>', font) + '</style>'.length)
writeFileSync(offline, app.replace('<head>', `<head>${photos}${fonts}`))
console.log('Gebeta-preview.html and Gebeta.com.html written')
