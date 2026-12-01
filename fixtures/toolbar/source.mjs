// fixtures/toolbar/source.mjs
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { chromium } from '@playwright/test'

const cwd = new URL('.', import.meta.url)
const url = process.env.SMEGGLECT_TOOLBAR_URL ?? 'http://127.0.0.1:5283'
const cli = async (...args) => JSON.parse((await promisify(execFile)(process.execPath,
  ['node_modules/smegglect/dist/bridge-cli.js', ...args, '--root', '.'], { cwd })).stdout)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(7000)
  await page.goto(url + '/fields')
  const panel = page.locator('smegglect-root')
  const pick = async selector => {
    await panel.getByRole('button', { name: 'Pick element', exact: true }).click()
    await page.locator(selector).click()
    return cli('selection')
  }
  const repeated = []
  for (const [id, file, snippet] of [
    ['compact-field', 'Fields.vue', '<VBtn id="compact-field"'],
    ['regular-field', 'App.vue', '<VBtn id="regular-field"'],
    ['first', 'Fields.vue', '<VBtn v-for='],
    ['second', 'Fields.vue', '<VBtn v-for='],
  ]) {
    const report = await pick('#' + id + ' .v-btn__content')
    const lines = (await readFile(new URL(file, cwd), 'utf8')).split('\n')
    const index = lines.findIndex(line => line.includes(snippet))
    assert.equal(report.source.file, file, JSON.stringify(report))
    assert.equal(report.source.line, index + 1, JSON.stringify(report.source))
    assert.equal(report.source.column, lines[index].indexOf(snippet) + 1)
    assert.equal(report.source.component, 'VBtn')
    assert.equal(report.source.density, id === 'compact-field' ? 'compact' : undefined)
    assert.equal(report.source.renderedTag, 'span')
    if (id === 'first' || id === 'second') repeated.push(report.descriptors)
    console.log(id, report.source.file, report.source.line, report.source.column, report.source.density ?? '')
  }
  assert.notDeepEqual(repeated[0], repeated[1])
  await page.addStyleTag({ content: '.toolbar { --input-height: 28px } #input { height:var(--input-height); min-height:32px }' })
  await pick('#input')
  await panel.locator('[data-node="measurements"]').click()
  await panel.locator('[data-node="measure:size"]').click()
  await panel.locator('[data-node="measure:height"]').click()
  await panel.getByText(/--input-height = 28px/).waitFor()
  await panel.getByRole('button', { name: 'Match height', exact: true }).click()
  await page.locator('#output').click()
  await panel.locator('.compose .add').click()
  await panel.locator('.dock [aria-label^="Issues"]').click()
  await panel.locator('.foot .primary').click()
  const toast = panel.locator('.toast').filter({ hasText: /bat_/ })
  const batch = /bat_[\w-]+/.exec(await toast.innerText())[0]
  const item = (await cli('work')).open.find(item => item.batch_id === batch)
  const report = await cli('evidence', batch, item.issue_id)
  const json = JSON.stringify(report)
  assert.match(json, /--input-height = 28px/)
  assert.match(json, /min-height: 32px/)
  assert.match(json, /border-box bounds 32px/)
  console.log('On-demand height evidence reached the agent, with the resolved token, minimum and border box')
}
finally { await browser.close() }
