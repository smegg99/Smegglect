// fixtures/toolbar/test.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdtemp, readdir, readFile, rm, symlink } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const fixture = fileURLToPath(new URL('.', import.meta.url))
const root = await mkdtemp(join(fixture, '.run-'))
const files = ['App.vue', 'Fields.vue', 'Selector.vue', 'development.ts', 'index.html', 'main.ts', 'package.json', 'vite.config.ts']
const tests = ['relations.mjs', 'review.mjs', 'source.mjs']
let server
async function run(file, cwd, url) {
  const test = spawn(process.execPath, [file], {
    cwd, stdio: 'inherit', env: { ...process.env, SMEGGLECT_TOOLBAR_URL: url },
  })
  const [status] = await once(test, 'exit')
  if (status !== 0) throw Error(file + ' failed')
}
try {
  for (const name of [...files, ...tests]) await cp(join(fixture, name), join(root, name))
  await symlink(join(fixture, 'node_modules'), join(root, 'node_modules'))
  const vite = join(fixture, '../../node_modules/vite/bin/vite.js')
  const build = spawn(process.execPath, [vite, 'build'], { cwd: root, stdio: 'inherit' })
  assert.equal((await once(build, 'exit'))[0], 0)
  const assets = join(root, 'dist/assets')
  const scripts = (await readdir(assets)).filter(name => name.endsWith('.js'))
  assert.ok(scripts.length)
  const markers = ['__smegglectSite', 'open-input-settings-pl', 'smegglect-root', 'smegglect.instances']
  for (const name of scripts) {
    const source = await readFile(join(assets, name), 'utf8')
    for (const marker of markers) assert.ok(!source.includes(marker), name + ' contains ' + marker)
  }
  console.log('Default toolbar production build excluded the overlay, template hooks, and reproduction action')
  const reservation = createServer().listen(0, '127.0.0.1')
  await once(reservation, 'listening')
  const port = reservation.address().port
  await new Promise(resolve => reservation.close(resolve))
  const url = 'http://127.0.0.1:' + port
  server = spawn(process.execPath, [vite, '--port', String(port)],
    { cwd: root, stdio: 'inherit' })
  for (let n = 0; n < 100; n++) {
    if (server.exitCode !== null) throw Error('Toolbar server exited')
    if (await fetch(url).then(response => response.ok).catch(() => false)) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  for (const name of tests) await run(name, root, url)
  for (const name of ['rules.mjs', 'codex.mjs']) await run(name, fixture, url)
}
finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill('SIGTERM')
    await stopped
  }
  await rm(root, { recursive: true, force: true })
}
