// fixtures/toolbar/relations.mjs
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { chromium } from '@playwright/test'

const cwd = new URL('.', import.meta.url)
const url = process.env.SMEGGLECT_TOOLBAR_URL ?? 'http://127.0.0.1:5283'
const cli = async (...args) => JSON.parse((await promisify(execFile)(process.execPath,
  ['node_modules/smegglect/dist/bridge-cli.js', ...args, '--root', '.'], { cwd })).stdout)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(8000)
  await page.goto(url)
  const panel = page.locator('smegglect-root')
  const picker = panel.getByRole('button', { name: 'Pick element', exact: true })
  async function pick(selector, extend = false) {
    if (await picker.getAttribute('aria-pressed') !== 'true') await picker.click()
    await page.locator(selector).click({ position: { x: 7, y: 9 }, modifiers: extend ? ['Shift'] : [] })
  }
  const suggest = name => panel.locator('.suggestions').getByRole('button', { name, exact: true })
  await pick('#input')
  await panel.getByRole('button', { name: 'Match height', exact: true }).click()
  await page.keyboard.press('Escape')
  await suggest('Match height').waitFor()
  await pick('#output', true)
  for (const label of ['Match height', 'Match width', 'Align top edges']) await suggest(label).waitFor()
  await pick('.toolbar > button:last-child', true)
  await suggest('Distribute evenly').click()
  await panel.locator('.compose .add').click()
  await pick('#input')
  await pick('#output', true)
  await suggest('Match width').click()
  await panel.locator('.compose .add').click()
  await pick('#input')
  await pick('#output', true)
  await suggest('Align top edges').click()
  await panel.locator('.compose .add').click()
  await page.keyboard.press('Alt+Shift+M')
  if (await picker.getAttribute('aria-pressed') !== 'true') await picker.click()
  const a = await page.locator('#input').boundingBox()
  await page.mouse.move(a.x + a.width + 6, a.y + a.height / 2)
  await panel.locator('.measure-label.hover').filter({ hasText: 'gap 12' }).waitFor()
  await page.mouse.down()
  await page.mouse.up()
  await suggest('Set gap').waitFor()
  const handle = panel.locator('.resize-handle')
  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await panel.locator('.size-ghost').filter({ hasText: '13 px' }).waitFor()
  await page.keyboard.press('Enter')
  await panel.locator('.compose input[type=number]').fill('16')
  await panel.locator('.compose .add').click()
  await panel.locator('.dock [aria-label^="Issues"]').click()
  await panel.locator('.foot .primary').click()
  const batch = /bat_[\w-]+/.exec(await panel.locator('.toast').filter({ hasText: /bat_/ }).innerText())[0]
  const items = (await cli('work')).open.filter(item => item.batch_id === batch)
  assert.equal(items.length, 4)
  const results = {}
  for (const item of items) {
    const { issue: evidence } = await cli('evidence', batch, item.issue_id)
    const id = evidence.intent.preset.id
    if (id === 'match-width') {
      const { checkIssue, evaluateLayout } = await import('smegglect/core')
      const legacy = structuredClone(evidence)
      delete legacy.intent.tolerance
      assert.deepEqual(checkIssue(legacy, 'legacy'), [])
      assert.equal(evaluateLayout(legacy, evidence.evidence).status, 'pass')
      delete legacy.evidence.b
      assert.deepEqual(checkIssue(legacy, 'legacy'), [])
      assert.equal(evaluateLayout(legacy, evidence.evidence).status, 'unable-to-verify')
    }
    if (id === 'equal-gaps') assert.equal(evidence.intent.params.axis, 'horizontal')
    if (id === 'set-gap') assert.deepEqual(evidence.intent.params, { distance: '16', axis: 'horizontal' })
    const sample = await cli('check', batch, item.issue_id)
    results[id] = sample.verdict?.status
    if (id === 'set-gap') {
      assert.equal(sample.verdict.target, 12)
      const css = await page.addStyleTag({ content: '.toolbar { gap:16px }' })
      assert.equal((await cli('check', batch, item.issue_id)).verdict.status, 'pass')
      await css.evaluate(element => element.remove())
    }
  }
  assert.equal(results['match-width'], 'pass')
  assert.equal(results.align, 'fail')
  assert.equal(results['set-gap'], 'fail')
  console.log('Reference cancellation, group suggestions, width, alignment, and keyboard gap preview verified through the broker')
}
finally { await browser.close() }
