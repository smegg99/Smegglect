// scripts/install-fixture.mjs
// A local tarball can change without changing its package version. Install the archive just built.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, renameSync, rmSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dir = resolve(process.argv[2] ?? '.')
const env = { cwd: dir, stdio: 'inherit' }
execFileSync('bun', ['install', '--silent'], env)
const modules = join(dir, 'node_modules')
const temp = mkdtempSync(join(modules, '.smegglect-pack-'))
const next = join(temp, 'next')
const current = join(modules, 'smegglect')
try {
  mkdirSync(next)
  execFileSync('tar', ['-xzf', resolve('fixtures/pack/smegglect.tgz'), '-C', next, '--strip-components=1'])
  for (const cache of [join(modules, '.vite'), join(dir, '.nuxt')]) rmSync(cache, { recursive: true, force: true })
  if (existsSync(current)) renameSync(current, join(temp, 'old'))
  try { renameSync(next, current) }
  catch (error) {
    if (existsSync(join(temp, 'old'))) renameSync(join(temp, 'old'), current)
    throw error
  }
}
finally { rmSync(temp, { recursive: true, force: true }) }
