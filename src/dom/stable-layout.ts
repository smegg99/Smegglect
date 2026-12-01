// src/dom/stable-layout.ts
import { evaluateLayout, LAYOUT_TOLERANCE, type LayoutVerdict } from '../core/verdict'
import type { Issue } from '../core/model'
import type { EngineContext } from './engine/context'
import type { Engine } from './engine/types'
import type { RuleView } from './layout-rules'

/** Wait for three consecutive matching samples, bounded even for a continuously animated target. */
export async function stableReading(
  ctx: EngineContext, check: Engine['liveCheck'], original: Issue, view: RuleView,
) {
  const issue = structuredClone(view.baseline ?? original)
  issue.evidence.capture.viewport = { width: view.width, height: view.height }
  let sample = await check(issue, true, view.expectation)
  const reproduction = sample.reproduction ?? 'none'
  const unable = (reason: string) => ({
    reproduction, location: sample.location, screen: sample.conditions.screen,
    verdict: { status: 'unable-to-verify',
      tolerance: issue.intent.tolerance ?? LAYOUT_TOLERANCE,
      reason, relation: view.expectation, property: '', units: 'css-px' } satisfies LayoutVerdict,
  })
  if (sample.reproduction && sample.reproduction !== 'ready') return unable('setup-' + reproduction)
  let previous = ''
  let stable = 0
  const end = Date.now() + 2200
  while (!ctx.live.destroyed && Date.now() < end) {
    const signature = JSON.stringify([sample.status, sample.now, sample.movement])
    stable = signature === previous ? stable + 1 : 0
    if (stable >= 2 && ctx.doc.fonts?.status !== 'loading') break
    previous = signature
    await new Promise(done => setTimeout(done, 50))
    sample = await check(issue, false, view.expectation)
  }
  if (stable < 2 || ctx.doc.fonts?.status === 'loading' || ctx.live.destroyed) {
    return unable('unstable-layout')
  }
  if (!sample.now || !sample.sameConditions || (sample.referenceStatus && sample.referenceStatus !== 'live')
    || sample.found) return unable(sample.verdict?.reason ?? sample.status)
  if (!view.baseline && view.expectation !== 'stack') return unable('capture-baseline-at-this-size')
  return { reproduction, location: sample.location, screen: sample.conditions.screen,
    bounds: { a: sample.now.a.bounds, b: sample.now.b?.bounds },
    verdict: sample.verdict ?? evaluateLayout(issue, sample.now) ?? unable('unsupported').verdict }
}
