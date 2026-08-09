import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, relative } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const requiredFiles = [
  'LICENSE', 'README.md', 'README.zh-CN.md', '.github/SECURITY.md', 'docs/PRIVACY.md',
  '.github/CONTRIBUTING.md', '.github/CODE_OF_CONDUCT.md', 'CHANGELOG.md',
  'docs/KNOWN_LIMITATIONS.md', 'docs/TRADEMARKS.md',
  'docs/THIRD_PARTY_NOTICES.md', '.gitignore', '.nvmrc', 'docs/THREAT_MODEL.md',
  'docs/CRYPTOGRAPHY.md', 'docs/BACKUP_FORMAT.md', 'docs/DEPLOYMENT.md',
  'docs/TESTING.md', 'docs/RELEASE_CHECKLIST.md',
  'docs/design/PRODUCT_DECISIONS.md', 'docs/design/DESIGN_SYSTEM.md', 'vercel.json',
  'tests/fixtures/v1-synthetic.jiyuan', 'tests/fixtures/README.md',
  '.env.example',
]

const missing = requiredFiles.filter((path) => !existsSync(resolve(root, path)))
if (missing.length) throw new Error(`Missing public-review files: ${missing.join(', ')}`)

const defaultReadme = readFileSync(resolve(root, 'README.md'), 'utf8')
const simplifiedChineseReadme = readFileSync(resolve(root, 'README.zh-CN.md'), 'utf8')
if (!defaultReadme.startsWith('# Letters Beyond Reach\n') || !defaultReadme.includes('[简体中文](README.zh-CN.md)')) {
  throw new Error('README.md must remain the English default introduction with a simplified-Chinese link.')
}
if (!simplifiedChineseReadme.startsWith('# 寄往远方\n') || !simplifiedChineseReadme.includes('[English](README.md)')) {
  throw new Error('README.zh-CN.md must retain the complete simplified-Chinese introduction and English link.')
}

const packageJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
if (packageJson.license !== 'AGPL-3.0-or-later') throw new Error('package.json license must match LICENSE.')
if (packageJson.private !== true) throw new Error('Keep private:true to prevent accidental npm publication.')
if (!packageJson.engines?.node || !packageJson.packageManager) throw new Error('Node and package-manager versions must be declared.')

const exampleEnvironment = readFileSync(resolve(root, '.env.example'), 'utf8')
for (const name of ['VITE_SOURCE_URL=', 'VITE_SOURCE_REVISION=']) {
  if (!exampleEnvironment.includes(name)) throw new Error(`.env.example is missing ${name}`)
}

const deployment = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8'))
const deploymentHeaders = (deployment.headers ?? []).flatMap((rule) => rule.headers ?? [])
const headerMap = new Map(deploymentHeaders.map((header) => [header.key.toLowerCase(), header.value]))
for (const name of [
  'content-security-policy', 'permissions-policy', 'referrer-policy',
  'strict-transport-security', 'x-content-type-options', 'x-frame-options',
]) {
  if (!headerMap.has(name)) throw new Error(`vercel.json is missing ${name}.`)
}
if (!headerMap.get('content-security-policy')?.includes("frame-ancestors 'none'")) {
  throw new Error('Deployment CSP must deny framing at the HTTP layer.')
}
const cacheRules = new Map(
  (deployment.headers ?? []).map((rule) => [
    rule.source,
    new Map((rule.headers ?? []).map((header) => [header.key.toLowerCase(), header.value])),
  ]),
)
for (const source of [
  '/', '/index.html', '/sw.js', '/manifest.webmanifest',
  '/manifest.en.webmanifest', '/manifest.zh-TW.webmanifest', '/icons/(.*)',
]) {
  if (!cacheRules.get(source)?.get('cache-control')?.includes('no-cache')) {
    throw new Error(`vercel.json must revalidate ${source}.`)
  }
}
if (!cacheRules.get('/assets/(.*)')?.get('cache-control')?.includes('immutable')) {
  throw new Error('Hashed production assets must use immutable caching.')
}

const lockSource = readFileSync(resolve(root, 'package-lock.json'), 'utf8')
if (lockSource.includes('registry.npmmirror.com')) throw new Error('Lockfile still trusts an unreviewed registry mirror.')
const nonOfficialTarballs = [...lockSource.matchAll(/"resolved":\s*"(https:[^"]+)"/g)]
  .map((match) => match[1])
  .filter((url) => !url.startsWith('https://registry.npmjs.org/'))
if (nonOfficialTarballs.length) throw new Error(`Non-official package tarball: ${nonOfficialTarballs[0]}`)

function filesBelow(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry)
    return statSync(path).isDirectory() ? filesBelow(path) : [path]
  })
}

const sourceFiles = filesBelow(resolve(root, 'src')).filter((path) => /\.(?:ts|tsx|css)$/.test(path))
const forbiddenNetwork = /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|WebTransport)\b|sendBeacon\s*\(/
for (const path of sourceFiles) {
  const source = readFileSync(path, 'utf8')
  if (forbiddenNetwork.test(source)) {
    throw new Error(`Runtime network API found in ${relative(root, path)}; review the privacy boundary explicitly.`)
  }
  const externalUrls = [...source.matchAll(/https?:\/\/[^'"\s)]+/g)]
    .map((match) => match[0])
    .filter((url) => url !== 'http://www.w3.org/2000/svg')
  if (externalUrls.length) throw new Error(`External runtime URL found in ${relative(root, path)}: ${externalUrls[0]}`)
}

const ignore = readFileSync(resolve(root, '.gitignore'), 'utf8')
for (const boundary of ['AGENTS.md', 'sources/', '.playwright-cli/', 'design/concepts/', 'design/audit/']) {
  if (!ignore.includes(boundary)) throw new Error(`.gitignore must exclude ${boundary}`)
}

const fixture = readFileSync(resolve(root, 'tests/fixtures/v1-synthetic.jiyuan'), 'utf8')
if (!fixture.includes('letters-to-faraway-encrypted-backup') || fixture.includes('妈妈')) {
  throw new Error('The published backup fixture must remain visibly synthetic and versioned.')
}

console.log('Public source boundary verified: required disclosures, official lockfile, and no application network APIs.')
