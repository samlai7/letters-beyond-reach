import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, relative } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, 'dist')

function filesBelow(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry)
    return statSync(path).isDirectory() ? filesBelow(path) : [path]
  })
}

function digest() {
  const hash = createHash('sha256')
  for (const path of filesBelow(dist).sort()) {
    hash.update(relative(dist, path).replaceAll('\\', '/'))
    hash.update('\0')
    hash.update(readFileSync(path))
    hash.update('\0')
  }
  return hash.digest('hex')
}

function build() {
  execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' })
  return digest()
}

const first = build()
const second = build()
if (first !== second) throw new Error(`Build is not reproducible: ${first} != ${second}`)
console.log(`Reproducible production build: sha256 ${first}`)
