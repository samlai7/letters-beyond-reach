import { readFileSync } from 'node:fs'

const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))
const allowed = new Set([
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC-BY-4.0',
  'ISC',
  'MIT',
  'MIT-0',
  'MPL-2.0',
])
const failures = []
const counts = new Map()

for (const [path, metadata] of Object.entries(lock.packages ?? {})) {
  if (!path) continue
  const license = metadata.license
  if (typeof license !== 'string' || !allowed.has(license)) {
    failures.push(`${path}: ${license ?? 'missing license'}`)
    continue
  }
  counts.set(license, (counts.get(license) ?? 0) + 1)
}

if (failures.length) {
  throw new Error(`Unreviewed dependency licenses:\n${failures.join('\n')}`)
}

console.log(`Dependency licenses reviewed: ${JSON.stringify(Object.fromEntries([...counts].sort()))}`)
