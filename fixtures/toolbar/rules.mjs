// fixtures/toolbar/rules.mjs
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { promisify } from 'node:util'
import { mkdtemp, cp, symlink, readFile, writeFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

// This copy owns its source files, Vite process, broker and browser profile for the entire restart test.
const fixture = fileURLToPath(new URL('.', import.meta.url))
const root = await mkdtemp(join(fixture, '.run-'))
const exec = promisify(execFile)
let server
let browser
const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const port = String(reservation.address().port)
await new Promise(resolve => reservation.close(resolve))
const url = 'http://127.0.0.1:' + port
const cli = async (...args) => (await exec(process.execPath, ['node_modules/smegglect/dist/bridge-cli.js', ...args, '--root', '.'], { cwd: root })).stdout
async function start() {
  server = spawn(process.execPath, [join(fixture, '../../node_modules/vite/bin/vite.js'), '--port', port], { cwd: root, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error('fixture server exited')
    if (await fetch(url).then(r => r.ok).catch(() => false)) return
    await new Promise(r => setTimeout(r, 100))
  }
  throw Error('fixture server startup timed out')
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const stopped = once(server, 'exit')
  server.kill('SIGTERM')
  await stopped
}
try {
  for (const file of ['App.vue', 'Fields.vue', 'Selector.vue', 'index.html', 'main.ts', 'development.ts', 'vite.config.ts', 'package.json']) {
    await cp(join(fixture, file), join(root, file))
  }
  await symlink(join(fixture, 'node_modules'), join(root, 'node_modules'))
  await start()
  browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  let page = await context.newPage()
  let panel = page.locator('smegglect-root')
  const pick = async id => {
    await panel.getByRole('button', { name: 'Pick element', exact: true }).click()
    await page.locator(id).click()
  }
  const issues = () => panel.locator('.dock [aria-label^="Issues"]').click()
  const send = async () => {
    const previous = new Set(JSON.parse(await cli('work', '--no-claim')).open.map(item => item.batch_id))
    await panel.locator('.compose .add').click()
    await issues()
    await panel.locator('.foot .primary').click()
    for (let i = 0; i < 50; i++) {
      const item = JSON.parse(await cli('work')).open.find(item => !previous.has(item.batch_id))
      if (item) return item
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    throw Error('submitted batch did not appear in the broker')

  }
  await page.goto(url)
  await pick('#input')
  await panel.getByRole('button', { name: 'Match height', exact: true }).click()
  await page.locator('#output').click()
  await panel.locator('summary').filter({ hasText: 'Watch nearby controls' }).click()
  await panel.getByRole('checkbox', { name: 'Monitor' }).check()
  await panel.getByRole('checkbox', { name: 'Protect width and height' }).check()
  const item = await send()
  const style = join(root, 'Selector.vue')
  const original = await readFile(style, 'utf8')
  await writeFile(style, original.replace('height: 32px', 'height: 40px'))
  await cli('report', item.batch_id, item.issue_id, '--state', 'needs-review')
  await panel.locator(`[data-batch="${item.batch_id}"]`).click()
  await panel.locator(`[data-sent-issue="${item.issue_id}"]`).click()
  await panel.getByRole('button', { name: 'Accept', exact: true }).click()
  await panel.getByRole('button', { name: 'Keep as layout check' }).click()
  await page.close()
  await stop()
  await start()
  page = await context.newPage()
  panel = page.locator('smegglect-root')
  await page.goto(url)
  await issues()
  await panel.getByText('Layout checks (1)').click()
  const section = panel.locator('details').filter({ has: page.locator('summary', { hasText: 'Layout checks' }) }).first()
  await section.getByRole('button', { name: 'Check layout' }).click()
  await section.locator('[data-verdict="pass"][data-reason="within-tolerance"]').waitFor()
  await section.locator('select').selectOption('stack')
  await section.getByRole('button', { name: 'Add viewport' }).click()
  await section.getByText('Unable to verify', { exact: false }).waitFor()
  const portrait = await context.newPage()
  await portrait.setViewportSize({ width: 390, height: 844 })
  await portrait.goto(url)
  await portrait.locator('smegglect-root').waitFor({ state: 'attached' })
  await section.getByRole('button', { name: 'Check layout' }).click()
  await section.locator('[data-verdict="pass"][data-reason="vertical-order"]').waitFor()
  const app = join(root, 'App.vue')
  const desktopAndPortrait = await readFile(app, 'utf8')
  await writeFile(app, desktopAndPortrait.replace('flex-direction: column', 'flex-direction: row'))
  // No manual run here: the matching open viewport must recheck after HMR.
  await section.locator('[data-verdict="fail"][data-reason="vertical-order"]').waitFor()
  await section.getByRole('button', { name: 'Check layout' }).click()
  await section.locator('[data-verdict="fail"][data-reason="vertical-order"]').waitFor()
  assert.equal(await section.locator('[data-verdict="pass"][data-reason="within-tolerance"]').count(), 1)
  await section.getByRole('button', { name: 'Report regression' }).click()
  await section.getByRole('button', { name: 'Report regression' }).waitFor({ state: 'detached' })
  const queue = JSON.parse(await cli('work')).open
  assert.equal(queue.length, 1)
  const linked = JSON.parse(await cli('evidence', queue[0].batch_id, queue[0].issue_id))
  assert.ok(JSON.stringify(linked).includes('regression'))
  const recheck = JSON.parse(await cli('check', queue[0].batch_id, queue[0].issue_id))
  assert.equal(recheck.verdict.reason, 'vertical-order', JSON.stringify(recheck))
  assert.equal(recheck.verdict.status, 'fail')
  assert.equal(recheck.conditions.viewport.width, 390)
  assert.deepEqual(page.viewportSize(), { width: 1280, height: 800 })
  console.log('Saved rule survived restart, desktop passed, portrait failed, one linked report')
  await portrait.close()
  const changed = desktopAndPortrait.replace('id="input"', 'id="input-after-refactor"')
  await writeFile(app, changed)
  await page.locator('#input-after-refactor').waitFor()
  const missing = section.locator('[data-reason="target-unavailable"]')
  await missing.waitFor()
  const relink = section.locator('details.fold').filter({ has: page.locator('summary', { hasText: 'Relink A' }) })
  await relink.locator('summary').click()
  await relink.getByRole('button', { name: 'Pick element' }).click()
  await page.locator('#input-after-refactor').click()
  await relink.getByRole('button', { name: 'Confirm replacement' }).click()
  await section.locator('[data-verdict="pass"][data-reason="within-tolerance"]').waitFor()
  console.log('Saved rule relinked the renamed target through the overlay')

  await page.addStyleTag({ content: '.toolbar > button:last-child {width:200px}' })
  const run = section.getByRole('button', { name: 'Check layout' })
  await run.click()
  await section.locator('[data-reason="watched-protected-property-changed"]').waitFor()
  await section.getByRole('button', { name: 'Use new measurements as baseline' }).click()
  await run.click()
  await section.locator('[data-verdict="pass"][data-reason="within-tolerance"]').waitFor()
  console.log('Rebaseline accepted the new protected control size')

  await page.locator('#settings-pl').click()
  await pick('#dialog-input')
  await panel.getByRole('button', { name: 'Match height', exact: true }).click()
  await page.locator('#dialog-output').click()
  await panel.locator('.compose select').selectOption('open-input-settings-pl')
  const dialog = await send()
  await page.getByRole('button', { name: 'Zamknij' }).click()
  const checked = JSON.parse(await cli('check', dialog.batch_id, dialog.issue_id, '--reproduce'))
  assert.equal(checked.reproduction, 'ready', JSON.stringify({ checked, requested: JSON.parse(await cli('evidence', dialog.batch_id, dialog.issue_id)).intent }))
  assert.equal(checked.verdict.status, 'pass')
  console.log('Registered Polish dialog setup ran and verified live through the CLI')
  const development = join(root, 'development.ts')
  const actions = await readFile(development, 'utf8')
  const ready = "await new Promise(requestAnimationFrame)"
  for (const [expected, code] of [
    ['unavailable', actions.replace("id: 'open-input-settings-pl'", "id: 'removed'")],
    ['timeout', actions.replace(ready, 'await new Promise(() => {})')],
    ['wrong-view', actions.replace(ready, "document.querySelector('dialog[open]')?.close()")],
  ]) {
    await writeFile(development, code)
    await page.reload()
    await panel.getByRole('button', { name: 'Pick element', exact: true }).waitFor()
    const result = JSON.parse(await cli('check', dialog.batch_id, dialog.issue_id, '--reproduce'))
    assert.equal(result.reproduction, expected, JSON.stringify(result))
    assert.equal(result.verdict.status, 'unable-to-verify')
  }
  console.log('Missing, timed-out, and wrong-view setup actions stayed unverified')
  if (!await section.isVisible()) await issues()
  if (!await section.evaluate(node => node.open)) {
    await section.locator('summary').first().click()
  }
  const name = section.locator('input.field').first()
  await name.fill('Tuner toolbar sizing')
  await name.press('Tab')
  await section.getByRole('checkbox').uncheck()
  await page.reload()
  await panel.locator('.dock [aria-label^="Issues"]').waitFor()
  if (!await section.isVisible()) await issues()
  if (!await section.evaluate(node => node.open)) await section.locator('summary').first().click()
  assert.equal(await name.inputValue(), 'Tuner toolbar sizing')
  assert.ok(await section.getByRole('button', { name: 'Check layout' }).isDisabled())
  await section.getByRole('button', { name: 'Delete', exact: true }).click()
  await section.waitFor({ state: 'detached' })
  console.log('Renamed and disabled rule survived reload and was removed from the overlay')
}
finally {
  await browser?.close()
  await stop()
  await rm(root, { recursive: true, force: true })
}
