// src/dom/check.ts
// An agent's live check: the issue's target found again on this page and measured now.

import { evaluateLayout, type LayoutVerdict } from '../core/verdict'
import { compare, type Comparison } from '../core/compare'
import { px } from '../core/geometry'
import type { CaptureConditions, ElementDescriptor, Issue, Rect, SourceRef, TargetEvidence } from '../core/model'
import type { PresetRegistry } from '../core/presets'
import { cleanLocation } from '../core/redact'
import type { Readout } from './boxmodel'
import { conditions, rectOf, rendered } from './capture'
import { elementsOf, measure, type Operand } from './issue'
import { elsewhere, type PinStatus } from './pins'
import { candidateCount, nearestAncestor, resolve, resolveAgain } from './resolve'
import { movementOf } from './movement'
import { LAYOUT_TOLERANCE } from '../core/verdict'
import { windowOf } from './window'

type Measured = Omit<TargetEvidence, 'source'>

export interface Change {
  property: string
  then: string
  now: string
}

/** What the answering page shows its content under. */
interface PageConditions {
  visualScale: number
  screen?: string
  viewport: CaptureConditions['viewport']
  devicePixelRatio: number
  colorScheme: CaptureConditions['colorScheme']
}

/** Why a target is not on the page: what could have been it, and the nearest old ancestor still there. */
export interface Missing {
  /** Elements with the target's tag, id or test id, before its place and text were compared. */
  candidates: number
  ancestor: { step: string, levelsUp: number, bounds: Rect } | null
}

export interface IssueCheck {
  movement?: ReturnType<typeof movementOf>
  verdict?: LayoutVerdict
  reproduction?: 'ready' | 'unavailable' | 'timeout' | 'failed' | 'wrong-view'
  referenceStatus?: PinStatus | 'stale'
  status: PinStatus | 'unknown'
  location: string
  conditions: PageConditions
  /** The viewport, pixel ratio and colour scheme are the ones the issue was reported under. */
  sameConditions: boolean
  /** For an `unavailable` target. */
  missing?: Missing
  /**
   * Found by its place and attributes only: its text no longer matches the report,
   * often because of the fix.
   */
  found?: 'without-label'
  /** Where the issue was reported, when that is another page or screen. */
  reportedAt?: string
  now?: { a: Measured, b?: Measured }
  /** What differs from the report: rendered size, then each captured property. */
  changes?: Change[]
  /** The preset's A/B comparison, measured now. */
  comparison?: Comparison | null
}

/** What the person has selected, for an agent that was told "this". */
export interface SelectionReport {
  status: 'live' | 'none'
  location: string
  conditions: PageConditions
  kind?: 'dom' | 'group'
  targets?: string[]
  descriptors?: ElementDescriptor[]
  bounds?: Rect | null
  members?: Rect[]
  box?: Readout | null
  source?: SourceRef
}

export function pageConditions(doc: Document): PageConditions {
  const { viewport, devicePixelRatio, colorScheme, visualScale } = conditions(doc)
  return { viewport, devicePixelRatio, colorScheme, visualScale }
}

function sameConditions(now: PageConditions, then: CaptureConditions): boolean {
  return now.viewport.width === then.viewport.width
    && now.viewport.height === then.viewport.height
    && now.devicePixelRatio === then.devicePixelRatio
    && now.visualScale === then.visualScale
    && now.colorScheme === then.colorScheme
}

function missingOf(doc: Document, want: ElementDescriptor, attrs: readonly string[]): Missing {
  const ancestor = nearestAncestor(doc, want, attrs)
  return {
    candidates: candidateCount(doc, want, attrs),
    ancestor: ancestor && {
      step: ancestor.step,
      levelsUp: ancestor.levelsUp,
      bounds: rectOf(ancestor.element),
    },
  }
}

/** Where the issue's target is on this page: a live operand, or why there is none. */
interface Located {
  status: PinStatus
  op?: Operand
  /** Found without its label: only its place and attributes still match. */
  loose?: boolean
  missing?: Missing
}

/** One descriptor found again on the page. */
interface Hit {
  element: Element
  loose: boolean
}

function findOne(doc: Document, descriptor: ElementDescriptor, attrs: readonly string[]): Hit | Located {
  const resolved = resolveAgain(doc, descriptor, attrs)
  if (resolved.status === 'unavailable') {
    return { status: resolved.status, missing: missingOf(doc, descriptor, attrs) }
  }
  if (resolved.status !== 'resolved') return { status: resolved.status }
  return { element: resolved.element, loose: !!resolved.withoutLabel }
}

function target(issue: Issue, doc: Document, attrs: readonly string[]): Located {
  const a = issue.operands.a
  if (a.kind === 'dom') {
    const hit = findOne(doc, a.element, attrs)
    if (!('element' in hit)) return hit
    return { status: 'live', op: { kind: 'dom', element: hit.element }, loose: hit.loose }
  }
  const elements: Element[] = []
  let loose = false
  for (const descriptor of a.members) {
    const hit = findOne(doc, descriptor, attrs)
    if (!('element' in hit)) return hit
    loose ||= hit.loose || elements.includes(hit.element)
    elements.push(hit.element)
  }
  return {
    status: 'live',
    op: { kind: 'group', elements, ...(a.anchor !== undefined ? { anchor: a.anchor } : {}) },
    loose,
  }
}

function changes(then: TargetEvidence, now: Measured): Change[] {
  const out: Change[] = []
  for (const dimension of ['width', 'height'] as const) {
    if (px(then.bounds[dimension]) !== px(now.bounds[dimension])) out.push({
      property: `bounds.${dimension}`,
      then: px(then.bounds[dimension]),
      now: px(now.bounds[dimension]),
    })
  }
  for (const property of new Set([...Object.keys(then.properties), ...Object.keys(now.properties)])) {
    const was = then.properties[property] ?? ''
    const is = now.properties[property] ?? ''
    if (was !== is) out.push({ property, then: was, now: is })
  }
  return out
}

function inspectIssue(
  issue: Issue,
  doc: Document,
  registry: PresetRegistry,
  attrs: readonly string[],
  screen?: string,
): IssueCheck {
  const location = cleanLocation(windowOf(doc).location.href)
  const page = { ...pageConditions(doc), screen: conditions(doc, screen).screen }
  const said = { location, conditions: page, sameConditions: sameConditions(page, issue.evidence.capture) }
  if (elsewhere(issue, location, screen)) {
    return { status: 'elsewhere', ...said, reportedAt: issue.evidence.capture.location }
  }
  const found = target(issue, doc, attrs)
  if (!found.op) return { status: found.status, ...said, missing: found.missing }
  // Without a box nothing can be measured: the view it is in is hidden now.
  if (!elementsOf(found.op).every(visible)) return { status: 'hidden', ...said }
  const def = registry.byId.get(issue.intent.preset.id)
  if (!def) return { status: 'unknown', ...said }
  const a = measure(found.op, def, attrs)
  const bRef = issue.operands.b
  const bHit = bRef?.kind === 'dom' ? resolveAgain(doc, bRef.element, attrs) : null
  let referenceStatus: IssueCheck['referenceStatus'] = 'unavailable'
  if (bHit?.status === 'resolved') {
    referenceStatus = 'live'
    if (!visible(bHit.element)) referenceStatus = 'hidden'
    else if (bHit.withoutLabel || elementsOf(found.op).includes(bHit.element)) referenceStatus = 'stale'
  }
  else if (bHit) referenceStatus = bHit.status
  let b = bHit?.status === 'resolved' && referenceStatus === 'live'
    ? measure({ kind: 'dom', element: bHit.element }, def, attrs)
    : undefined
  const origin = issue.evidence.referenceCapture
  if (origin && issue.intent.params.reference === 'captured') {
    b = issue.evidence.b
    referenceStatus = b ? 'live' : 'unavailable'
  }
  else if (origin && (origin.location !== location || origin.screen !== page.screen
    || !sameConditions(page, origin))) {
    b = undefined
    referenceStatus = 'elsewhere'
  }
  const source = issue.evidence.a.source
  return {
    status: 'live',
    ...said,
    ...(bRef ? { referenceStatus } : {}),
    found: found.loose ? 'without-label' : undefined,
    now: { a, b },
    changes: changes(issue.evidence.a, a),
    comparison: compare(
      def,
      issue.intent.params,
      { ...a, source },
      b ? { ...b, source: issue.evidence.b?.source ?? source } : undefined,
    ),
  }
}

function visible(element: Element): boolean {
  return rendered(element) && element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
}

function stacked(check: IssueCheck, issue: Issue, doc: Document, attrs: readonly string[], reason?: string) {
  const verdict: LayoutVerdict = {
    status: 'unable-to-verify', relation: 'stack', property: 'vertical', units: 'css-px',
    tolerance: issue.intent.tolerance ?? LAYOUT_TOLERANCE, reason: reason ?? 'missing-reference',
  }
  const reference = check.now?.b
  if (reason || !check.now || !reference) return verdict
  const fits = [issue.operands.a, issue.operands.b].every(operand => {
    if (operand?.kind !== 'dom') return false
    const hit = resolve(doc, operand.element, attrs)
    if (hit.status !== 'resolved') return false
    const el = hit.element
    const bounds = el.getBoundingClientRect()
    return el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight
      && bounds.x >= 0 && bounds.right <= check.conditions.viewport.width
  })
  const target = check.now.a.bounds
  verdict.target = reference.bounds.y - target.y - target.height
  verdict.expected = 0
  verdict.status = fits && verdict.target >= -verdict.tolerance ? 'pass' : 'fail'
  verdict.reason = fits ? 'vertical-order' : 'label-clipped'
  return verdict
}

export function checkIssue(
  issue: Issue, doc: Document, registry: PresetRegistry, attrs: readonly string[], screen?: string,
  expectation = issue.intent.regression?.expected,
): IssueCheck {
  if (expectation === 'align') issue = {
    ...issue, intent: { ...issue.intent, preset: { id: 'align', version: 1 }, params: { edge: 'top' } },
  }
  const check = inspectIssue(issue, doc, registry, attrs, screen)
  let reason: string | undefined
  if (check.status !== 'live') reason = `target-${check.status}`
  else if (!check.sameConditions) reason = 'incompatible-conditions'
  else if (check.found) reason = 'target-stale'
  else if (check.referenceStatus && check.referenceStatus !== 'live') {
    reason = `reference-${check.referenceStatus}`
  }
  const win = windowOf(doc)
  check.verdict = expectation === 'stack' ? stacked(check, issue, doc, attrs, reason)
    : evaluateLayout(issue, check.now, reason, { x: win.scrollX, y: win.scrollY })
  if (issue.evidence.watched?.length && check.sameConditions && check.status !== 'elsewhere') {
    const tolerance = issue.intent.tolerance ?? LAYOUT_TOLERANCE
    check.movement = movementOf(issue, doc, attrs, tolerance)
    applyMovement(check)
  }
  return check
}

export function applyMovement(check: IssueCheck) {
  const constraint = check.movement?.find(entry => entry.constraint === 'unverified')
    ?? check.movement?.find(entry => entry.constraint === 'fail')
  if (constraint && check.verdict && check.verdict.status !== 'unable-to-verify') {
    check.verdict.status = constraint.constraint === 'fail' ? 'fail' : 'unable-to-verify'
    check.verdict.reason = 'watched-' + constraint.status
  }
}
