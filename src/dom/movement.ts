// src/dom/movement.ts
import { shift } from '../core/geometry'
import type { Issue, Rect, WatchedControl } from '../core/model'
import { rectOf, rendered } from './capture'
import { chipOf, describe, parentOf } from './describe'
import { resolve } from './resolve'

export function watchControls(
  controls: { element: Element, protect: (keyof Rect)[] }[], attrs: readonly string[],
) {
  return controls.slice(0, 8).map(({ element, protect }): WatchedControl => {
    const holder = parentOf(element)
    const parent = holder ? { element: describe(holder, attrs), bounds: rectOf(holder) } : undefined
    return { element: describe(element, attrs), bounds: rectOf(element), parent, protect }
  })
}

interface Movement {
  label: string
  status: string
  before: Rect
  after?: Rect
  delta?: Rect
  container?: { x: number, y: number }
  constraint?: 'fail' | 'unverified'
}

export function movementOf(
  issue: Issue, doc: Document, attrs: readonly string[], tolerance: number,
): Movement[] {
  const original = issue.evidence.capture.scroll
  const window = doc.defaultView
  return (issue.evidence.watched ?? []).map(control => {
    const before = shift(
      control.bounds, original.x - (window?.scrollX ?? 0), original.y - (window?.scrollY ?? 0),
    )
    const hit = resolve(doc, control.element, attrs)
    const result: Movement = { label: chipOf(control.element), before, status: hit.status }
    if (control.protect.length) result.constraint = 'unverified'
    if (hit.status !== 'resolved') return result
    if (!rendered(hit.element) || !hit.element.checkVisibility({ visibilityProperty: true })) {
      result.status = 'hidden'
      return result
    }
    const after = rectOf(hit.element)
    const delta = { x: after.x - before.x, y: after.y - before.y,
      width: after.width - before.width, height: after.height - before.height }
    result.after = after
    if (control.parent) {
      const holder = resolve(doc, control.parent.element, attrs)
      if (holder.status !== 'resolved' || holder.element !== parentOf(hit.element)) {
        result.status = 'parent-unavailable'
        return result
      }
      const now = rectOf(holder.element)
      const then = shift(
        control.parent.bounds, original.x - (window?.scrollX ?? 0), original.y - (window?.scrollY ?? 0),
      )
      result.container = { x: now.x - then.x, y: now.y - then.y }
      delta.x -= result.container.x
      delta.y -= result.container.y
    }
    result.delta = delta
    const changed = control.protect.some(property => Math.abs(delta[property]) > tolerance)
    result.constraint = changed ? 'fail' : undefined
    result.status = changed ? 'protected-property-changed' : 'measured'
    return result
  })
}
