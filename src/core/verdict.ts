// src/core/verdict.ts
import { isNum, isObj, isStr } from './shape'
import { bottom, centerX, centerY, gaps, right, shift } from './geometry'
import type { Issue, Rect, TargetEvidence } from './model'

export const LAYOUT_TOLERANCE = 1
const relations = ['match-height', 'match-width', 'align', 'match-padding', 'set-gap', 'set-height']
export const measurable = (id: string) => relations.includes(id)
type Measurement = Pick<TargetEvidence, 'bounds' | 'members' | 'properties' | 'memberProperties'>
interface Measurements { a: Measurement, b?: Measurement }

export interface LayoutVerdict {
  status: 'pass' | 'fail' | 'unable-to-verify'
  relation: string
  property: string
  units: 'css-px'
  tolerance: number
  reason: string
  target?: number
  reference?: number
  targetDelta?: number
  referenceDelta?: number
  expected?: number
}

const readings: Record<string, (rect: Rect) => number> = {
  height: rect => rect.height, width: rect => rect.width,
  left: rect => rect.x, top: rect => rect.y, right, bottom,
  'center-x': centerX, 'center-y': centerY,
}

/** Evaluate only the requested relation against its immutable capture. */
export function evaluateLayout(
  issue: Issue,
  now?: Measurements,
  unavailable?: string,
  scroll = issue.evidence.capture.scroll,
): LayoutVerdict | undefined {
  const { preset, params, tolerance = LAYOUT_TOLERANCE } = issue.intent
  if (!measurable(preset.id)) return
  const gap = preset.id === 'set-gap'
  let property: string | undefined = preset.id.slice(6)
  if (preset.id === 'align') property = params.edge
  if (gap) property = params.axis
  if (preset.id === 'match-padding') property = 'padding-top'
  if (preset.id === 'set-height') property = 'height'
  const verdict: LayoutVerdict = {
    status: 'unable-to-verify', relation: preset.id, property: property ?? '',
    units: 'css-px', tolerance, reason: unavailable ?? 'missing-baseline',
  }
  if (!now || unavailable) return verdict
  if (!gap && issue.operands.a.kind === 'group') return groupVerdict(issue, now, verdict, scroll)
  return compareReadings(issue, now, verdict, scroll)
}

function compareReadings(
  issue: Issue, now: Measurements, verdict: LayoutVerdict, scroll: { x: number, y: number },
) {
  const { preset, params } = issue.intent
  const { property, tolerance } = verdict
  const gap = preset.id === 'set-gap'
  if (preset.id === 'set-height') {
    if (!params.distance?.trim() || !Number.isFinite(Number(params.distance))) return verdict
    verdict.expected = Number(params.distance)
    verdict.target = now.a.bounds.height
    verdict.targetDelta = verdict.target - issue.evidence.a.bounds.height
  }
  else if (property === 'padding-top') {
    const read = (evidence?: { properties: Record<string, string> }) => {
      const value = evidence?.properties['padding-top']
      return value?.endsWith('px') ? Number(value.slice(0, -2)) : NaN
    }
    const readings = [now.a, now.b, issue.evidence.a, issue.evidence.b].map(read)
    if (!readings.every(Number.isFinite)) return verdict
    verdict.target = read(now.a)
    verdict.reference = read(now.b)
    verdict.expected = verdict.reference
    verdict.targetDelta = verdict.target - read(issue.evidence.a)
    verdict.referenceDelta = verdict.reference - read(issue.evidence.b)
  }
  else if (gap) {
    const expected = Number(params.distance)
    if (!params.distance?.trim() || !Number.isFinite(expected) || expected < 0
      || (property !== 'horizontal' && property !== 'vertical')) return verdict
    if (now.a.members?.length !== 2 || issue.evidence.a.members?.length !== 2) return verdict
    const [actual] = gaps(now.a.members, property)
    const [original] = gaps(issue.evidence.a.members, property)
    if (actual === undefined || original === undefined) return verdict
    verdict.target = actual
    verdict.expected = expected
    verdict.targetDelta = actual - original
  }
  else {
    const read = property && Object.hasOwn(readings, property) ? readings[property] : undefined
    if (!read || !now.b || !issue.evidence.b) return verdict
    // Edges use document coordinates so scrolling alone cannot move a protected reference.
    const original = issue.evidence.capture.scroll
    verdict.target = read(shift(now.a.bounds, scroll.x, scroll.y))
    verdict.reference = read(shift(now.b.bounds, scroll.x, scroll.y))
    verdict.expected = verdict.reference
    verdict.targetDelta = verdict.target - read(shift(issue.evidence.a.bounds, original.x, original.y))
    verdict.referenceDelta = verdict.reference - read(shift(issue.evidence.b.bounds, original.x, original.y))
  }
  const moved = Math.abs(verdict.referenceDelta ?? 0) > tolerance
  const off = Math.abs(verdict.target - verdict.expected) > tolerance
  verdict.status = moved || off ? 'fail' : 'pass'
  verdict.reason = off ? 'outside-tolerance' : 'within-tolerance'
  if (moved) verdict.reason = 'reference-changed'
  return verdict
}

function groupVerdict(
  issue: Issue, now: Measurements, base: LayoutVerdict, scroll: { x: number, y: number },
) {
  if (issue.operands.a.kind !== 'group') return base
  const original = issue.evidence.a
  const members = now.a.members
  if (!members?.length || members.length !== original.members?.length) return base
  const results = members.map((bounds, index) => {
    const then = original.members?.[index]
    if (!then) return base
    const capture = { ...original, bounds: then, properties: original.memberProperties?.[index] ?? {} }
    const reading = { bounds, properties: now.a.memberProperties?.[index] ?? {} }
    return compareReadings({ ...issue, evidence: { ...issue.evidence, a: capture } },
      { a: reading, b: now.b }, { ...base }, scroll)
  })
  return results.find(result => result.status === 'unable-to-verify')
    ?? results.find(result => result.status === 'fail') ?? results[0]
}

export function isLayoutVerdict(value: unknown): value is LayoutVerdict {
  if (!isObj(value) || !['pass', 'fail', 'unable-to-verify'].includes(String(value.status))) return false
  const fields = ['status', 'relation', 'property', 'units', 'tolerance', 'reason']
  const numbers = ['target', 'reference', 'targetDelta', 'referenceDelta', 'expected']
  return value.units === 'css-px' && isNum(value.tolerance) && value.tolerance >= 0
    && ['relation', 'property', 'reason'].every(key => isStr(value[key], 64))
    && numbers.every(key => value[key] === undefined || isNum(value[key]))
    && Object.keys(value).every(key => fields.includes(key) || numbers.includes(key))
}
