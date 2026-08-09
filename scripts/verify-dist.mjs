import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, relative } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, 'dist')
if (!existsSync(dist)) throw new Error('dist/ is missing. Run npm run build first.')

function filesBelow(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry)
    return statSync(path).isDirectory() ? filesBelow(path) : [path]
  })
}

const files = filesBelow(dist)
if (files.some((path) => path.endsWith('.map'))) throw new Error('Production source maps must not be published.')

const html = readFileSync(resolve(dist, 'index.html'), 'utf8')
for (const token of ["connect-src 'none'", "script-src 'self'", "style-src 'self'", "object-src 'none'"]) {
  if (!html.includes(token)) throw new Error(`Production meta CSP is missing: ${token}`)
}
if (html.includes('__APP_CSP__')) throw new Error('CSP build placeholder was not replaced.')
if (/style=/.test(html)) throw new Error('Production HTML contains an inline style attribute.')

if (process.env.REQUIRE_SOURCE_LINK === '1') {
  const sourceURL = process.env.VITE_SOURCE_URL?.trim()
  const sourceRevision = process.env.VITE_SOURCE_REVISION?.trim()
  if (!sourceURL || !sourceRevision) throw new Error('A public AGPL deployment requires VITE_SOURCE_URL and VITE_SOURCE_REVISION.')
  let parsedSourceURL
  try { parsedSourceURL = new URL(sourceURL) } catch { throw new Error('VITE_SOURCE_URL must be an absolute HTTPS URL.') }
  if (parsedSourceURL.protocol !== 'https:') throw new Error('VITE_SOURCE_URL must use HTTPS.')
  const javascript = files.filter((path) => path.endsWith('.js')).map((path) => readFileSync(path, 'utf8')).join('\n')
  if (!javascript.includes(sourceURL)) throw new Error('The production bundle does not contain its configured corresponding-source URL.')
  if (!javascript.includes(sourceRevision)) throw new Error('The production bundle does not contain its configured source revision.')
}

for (const manifest of ['manifest.webmanifest', 'manifest.zh-TW.webmanifest', 'manifest.en.webmanifest']) {
  const parsed = JSON.parse(readFileSync(resolve(dist, manifest), 'utf8'))
  if (parsed.display_override?.includes('window-controls-overlay')) throw new Error(`${manifest} enables an unimplemented window-controls overlay.`)
  if (parsed.start_url !== '/' || parsed.scope !== '/') throw new Error(`${manifest} must disclose the root-path deployment contract.`)
}

const serviceWorker = readFileSync(resolve(dist, 'sw.js'), 'utf8')
if (serviceWorker.includes('__CACHE_VERSION__') || serviceWorker.includes('__PRECACHE_MANIFEST__')) {
  throw new Error('Service-worker build placeholders were not replaced.')
}
for (const path of files.map((file) => `/${relative(dist, file).replaceAll('\\', '/')}`).filter((path) => path !== '/sw.js')) {
  if (!serviceWorker.includes(JSON.stringify(path))) throw new Error(`Service worker does not precache ${path}`)
}

console.log(`Production artifact verified: ${files.length} files, strict CSP, manifests, and deterministic app shell.`)
