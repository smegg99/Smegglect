// fixtures/toolbar/codex.mjs
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const fixture = fileURLToPath(new URL('.', import.meta.url))
const bare = await mkdtemp(join(tmpdir(), 'smegglect-no-deps-'))
const root = await mkdtemp(join(fixture, '.run-'))
const frontend = join(root, 'frontend')
const cliPath = join(frontend, 'node_modules/smegglect/dist/bridge-cli.js')
const exec = promisify(execFile)
const cli = async (...args) => (await exec(process.execPath, [cliPath, ...args], { cwd: frontend })).stdout
const doctor = async () => JSON.parse(await cli('doctor', '--json'))
const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const port = String(reservation.address().port)
await new Promise(resolve => reservation.close(resolve))
let server, browser, listener
const config = join(root, '.codex/config.toml')
try {
  await mkdir(frontend)
  for (const file of ['App.vue', 'Selector.vue', 'Fields.vue', 'main.ts', 'development.ts', 'package.json', 'index.html']) {
    await cp(join(fixture, file), join(frontend, file))
  }
  await writeFile(join(frontend, 'vite.config.ts'), (await readFile(join(fixture, 'vite.config.ts'), 'utf8')).replace("bridgeRoot: '.', ", ''))
  await symlink(join(fixture, 'node_modules'), join(frontend, 'node_modules'))
  await writeFile(join(root, 'go.mod'), 'module example.local/toolbar\n')
  await exec('git', ['init', '-q', root])
  await mkdir(join(root, '.codex'))
  const unrelated = '# keep this comment\n[features]\n# existing configuration\n'
  await writeFile(config, unrelated)
  assert.equal((await doctor()).clients.state, 'none configured')
  await cli('init')
  const claude = await readFile(join(root, '.mcp.json'), 'utf8')
  await cli('init', '--agent', 'codex')
  const first = await readFile(config, 'utf8')
  assert.ok(first.startsWith(unrelated))
  await cli('init', '--agent', 'codex')
  assert.equal(await readFile(config, 'utf8'), first)
  assert.equal(await readFile(join(root, '.mcp.json'), 'utf8'), claude)
  assert.equal((await doctor()).project.state, root)
  await writeFile(config, first.replace('command = "node"', 'command = "other"'))
  await assert.rejects(cli('init', '--agent', 'codex'), /Rename or remove/)
  assert.equal(await readFile(config, 'utf8'), first.replace('command = "node"', 'command = "other"'))
  await writeFile(config, first)
  const fake = join(bare, 'node_modules/smegglect/dist')
  await mkdir(fake, { recursive: true })
  await writeFile(join(fake, 'bridge-cli.js'), '')
  const noDeps = JSON.parse(await cli('doctor', '--json', '--root', bare))
  assert.match(noDeps.dependencies.state, /missing @modelcontextprotocol\/sdk, zod/)
  assert.ok(noDeps.package.state.endsWith('bridge-cli.js'))
  console.log('Both clients installed, TOML and Claude config preserved, setup idempotent, conflict explained')
  server = spawn(process.execPath, [join(fixture, '../../node_modules/vite/bin/vite.js'), '--port', port], { cwd: frontend, stdio: 'ignore' })
  for (let n = 0; n < 100 && (await doctor()).broker.state !== 'reachable and authenticated'; n++) {
    if (server.exitCode !== null) throw Error('fixture Vite exited')
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  let diag = await doctor()
  assert.equal(diag.broker.state, 'reachable and authenticated')
  assert.equal(diag.pages.state, 'none')
  assert.equal(diag.agent.state, 'none observed')
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const panel = page.locator('smegglect-root')
  await page.goto('http://127.0.0.1:' + port)
  async function pick(selector) {
    await panel.getByRole('button', { name: 'Pick element', exact: true }).click()
    await page.locator(selector).click()
  }
  await page.evaluate(() => {
    const button = document.createElement('button')
    button.id = 'plain'
    button.textContent = 'Plain HTML'
    document.body.prepend(button)
  })
  await pick('#plain')
  diag = await doctor()
  assert.equal(diag.mapping.state, 'visual-only')
  assert.equal(diag.agent.state, 'none observed')
  listener = spawn(process.execPath, [cliPath, 'wait'], { cwd: frontend, stdio: 'ignore', env: { ...process.env, CODEX_THREAD_ID: 'diagnostic-test' } })
  for (let n = 0; n < 30 && !(await doctor()).agent.state.includes('listening'); n++) await new Promise(r => setTimeout(r, 100))
  assert.equal((await doctor()).agent.state, 'Codex listening')
  await pick('#input')
  assert.equal((await doctor()).mapping.state, 'exact')
  await panel.getByRole('button', { name: 'Match height', exact: true }).click()
  await page.locator('#output').click()
  await panel.locator('.compose .add').click()
  await panel.locator('.dock [aria-label^="Issues"]').click()
  await panel.locator('.foot .primary').click()
  await panel.locator('.toast').filter({ hasText: /bat_/ }).waitFor()
  assert.match((await doctor()).agent.state, /idle/)
  console.log('Doctor verified reachable broker, no page, visual-only HTML, exact Vue source, and live listening versus idle')
  if (process.argv.includes('--session')) {
    // Persist project trust only in this disposable client profile. Reuse the existing login.
    const sessionProfile = join(bare, 'codex')
    await mkdir(sessionProfile)
    const userProfile = process.env.CODEX_HOME ?? join(homedir(), '.codex')
    await symlink(join(userProfile, 'auth.json'), join(sessionProfile, 'auth.json'))
    await writeFile(join(sessionProfile, 'config.toml'), '[projects.' + JSON.stringify(root) + ']\ntrust_level = "trusted"\n')
    const prompt = '$smegglect. Use the actual smegglect MCP tools for every bridge operation. If those tools are unavailable, stop and identify the startup error. Claim the one submitted issue in this disposable UI fixture. Read its evidence. Change only frontend/Selector.vue so Input matches Output while Output stays unchanged. Ask the live page to check the result, then report needs-review with the current attempt. End after reporting. Include the two measured heights in your reply.'
    const run = exec('codex', ['exec', '--json', '--ephemeral', '-s', 'workspace-write',
      '-c', 'mcp_servers.smegglect.default_tools_approval_mode="approve"', '-C', root, prompt], { cwd: root, env: { ...process.env, CODEX_HOME: sessionProfile }, timeout: 240000, maxBuffer: 4000000 })
    run.child.stdin.end()
    const session = await run
    const events = session.stdout.trim().split('\n').map(line => JSON.parse(line))
    const calls = events.filter(event => event.type === 'item.completed' && event.item?.type === 'mcp_tool_call')
      .map(event => event.item.tool)
    console.log('Codex MCP tool calls', calls, [...new Set(events.map(event => event.item?.type ?? event.type))])
    if (!calls.includes('report_result')) console.log(events.filter(event => event.item?.type === 'agent_message').at(-1)?.item.text)
    for (const name of ['next_work', 'get_issue_evidence', 'check_issue', 'report_result']) assert.ok(calls.includes(name))

    assert.equal((await page.locator('#input').boundingBox()).height, 40)
    assert.equal((await page.locator('#output').boundingBox()).height, 40)
    const batches = JSON.parse(await cli('batches', '--root', root))
    assert.ok(JSON.stringify(batches).includes('needs-review'), JSON.stringify(batches))
    console.log('Real Codex session edited the toolbar and submitted the result')
  }
  else {
    const work = JSON.parse(await cli('work'))
    assert.equal(work.open.length, 1)
    assert.match((await doctor()).agent.state, /holds open work/)
  }
  await browser.close()
  browser = undefined
  const file = join(root, '.smegglect/bridge.json')
  const discovery = await readFile(file, 'utf8')
  const ended = once(server, 'exit')
  server.kill('SIGTERM')
  await ended
  server = undefined
  await writeFile(file, discovery, { mode: 0o600 })
  diag = await doctor()
  assert.equal(diag.broker.state, 'discovery present, broker unreachable')
  assert.ok(!JSON.stringify(diag).includes(JSON.parse(discovery).token))
  console.log('Stale discovery diagnosed without revealing credentials')
}
finally {
  await browser?.close()
  listener?.kill('SIGTERM')
  if (server && server.exitCode === null && server.signalCode === null) {
    const ended = once(server, 'exit')
    server.kill('SIGTERM')
    await ended
  }
  await rm(bare, { recursive: true, force: true })
  await rm(root, { recursive: true, force: true })
}
