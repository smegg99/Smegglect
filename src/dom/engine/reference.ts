// src/dom/engine/reference.ts
import type { Issue, PinnedReference } from '../../core/model'
import { createId } from '../../core/ids'
import { scrub } from '../../core/redact'
import { checkCapture, checkElement, checkEvidence } from '../../core/validate'
import { isObj } from '../../core/shape'
import { linkedIssue } from '../../core/review'
import { evaluateLayout } from '../../core/verdict'
import { conditions, evidenceOf, rendered } from '../capture'
import { reproduceIssue } from '../reproduce'
import { checkIssue, applyMovement } from '../check'
import { describe } from '../describe'
import { sourceOf } from '../providers'
import { resolve } from '../resolve'
import { composeView } from './compose'
import { patch, type EngineContext } from './context'
import { operandA } from './inspect'
import type { Engine } from './types'

function valid(value: unknown): value is PinnedReference {
  return isObj(value) && !checkCapture(value.capture, 'pin').length
    && !checkEvidence(value.evidence, 'pin').length && !checkElement(value.element, 'pin').length
}

function readReference(context: EngineContext, pin: PinnedReference) {
  const now = conditions(context.doc, context.options.screen?.())
  const origin = pin.capture
  if (origin.location !== now.location || origin.screen !== now.screen
    || origin.colorScheme !== now.colorScheme || origin.devicePixelRatio !== now.devicePixelRatio
    || origin.visualScale !== now.visualScale || origin.viewport.width !== now.viewport.width
    || origin.viewport.height !== now.viewport.height) return null
  const hit = resolve(context.doc, pin.element, context.attributes)
  if (hit.status !== 'resolved' || !rendered(hit.element)
    || !hit.element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null
  return { ...evidenceOf(hit.element, ['box', 'spacing'], context.attributes), source: pin.evidence.source }
}

/** Only the matching, open screen in this project may supply a live reference. */
function referenceChannel(context: EngineContext, key: string) {
  const channel = context.win.BroadcastChannel ? new context.win.BroadcastChannel(key) : null
  const pending = new Map<string, (value: PinnedReference['evidence'] | null) => void>()
  channel?.addEventListener('message', ({ data }) => {
    if (!isObj(data) || typeof data.id !== 'string') return
    if (data.kind === 'read' && valid(data.pin)) {
      const evidence = readReference(context, data.pin)
      if (evidence) channel.postMessage({ kind: 'answer', id: data.id, evidence })
    }
    if (data.kind === 'answer' && !checkEvidence(data.evidence, 'reference').length) {
      pending.get(data.id)?.(data.evidence as PinnedReference['evidence'])
    }
  })
  context.scope.add(() => {
    channel?.close()
    for (const finish of pending.values()) finish(null)
  })
  return async (pin: PinnedReference) => {
    const local = readReference(context, pin)
    if (local || !channel) return local
    const id = createId('ref')
    return new Promise<PinnedReference['evidence'] | null>(done => {
      const timeout = setTimeout(() => finish(null), 800)
      function finish(value: PinnedReference['evidence'] | null) {
        pending.delete(id)
        clearTimeout(timeout)
        done(value)
      }
      pending.set(id, finish)
      channel.postMessage({ id, kind: 'read', pin: scrub(pin) })
    })
  }
}

function liveChecker(context: EngineContext, request: ReturnType<typeof referenceChannel>) {
  const { doc, options, attributes } = context
  return async (original: Issue, reproduce = false, expectation = original.intent.regression?.expected) => {
    const issue = linkedIssue(original)
    const setup = reproduce ? await reproduceIssue(context, issue) : undefined
    const result = checkIssue(issue, doc, context.registry, attributes, options.screen?.(), expectation)
    if (setup) {
      result.reproduction = setup === 'ready' && result.status === 'elsewhere' ? 'wrong-view' : setup
      if (result.reproduction !== 'ready') {
        result.verdict = evaluateLayout(issue, undefined, `setup-${result.reproduction}`)
        return result
      }
    }
    const capture = issue.evidence.referenceCapture
    if (!capture || issue.intent.params.reference !== 'live' || !result.sameConditions
      || !result.now || result.found || result.referenceStatus !== 'elsewhere') return result
    if (!issue.evidence.b || issue.operands.b?.kind !== 'dom') return result
    const b = await request({ capture, evidence: issue.evidence.b, element: issue.operands.b.element })
    if (b) {
      result.now.b = b
      result.referenceStatus = 'live'
      const scroll = { x: context.win.scrollX, y: context.win.scrollY }
      result.verdict = evaluateLayout(issue, result.now, undefined, scroll)
      applyMovement(result)
    }
    return result
  }
}

export function referenceApi(context: EngineContext): Pick<Engine,
  'pinReference' | 'pinnedReference' | 'clearReference' | 'useReference' | 'liveCheck'> {
  const { doc, options, attributes, win } = context
  const key = `smegglect:reference:${options.project.id}`
  const request = referenceChannel(context, key)
  let pin: PinnedReference | null = null
  function read() {
    try {
      const stored: unknown = JSON.parse(win.localStorage.getItem(key) ?? 'null')
      pin = valid(stored) ? stored : null
    }
    catch { /* Storage can be unavailable in an embedded view. */ }
    return pin
  }
  return {
    pinnedReference: read,
    clearReference() {
      pin = null
      try { win.localStorage.removeItem(key) } catch { /* The in-memory pin was cleared. */ }
    },
    async pinReference() {
      const selected = operandA(context)
      if (selected?.kind !== 'dom') return null
      const element = selected.element
      const capture = conditions(doc, options.screen?.())
      const descriptor = describe(element, attributes)
      const evidence = evidenceOf(element, ['box', 'spacing'], attributes)
      pin = scrub({ capture, element: descriptor,
        evidence: { ...evidence, source: await sourceOf(element, options.sources ?? []) } })
      try { win.localStorage.setItem(key, JSON.stringify(pin)) } catch { /* Keep the pin for this window. */ }
      return pin
    },
    useReference(reference, property) {
      const pinned = read()
      const a = operandA(context)
      const id = property === 'padding-top' ? 'match-padding' : `match-${property}`
      const def = context.registry.byId.get(id)
      if (!pinned || a?.kind !== 'dom' || !def) return
      const draft = { a, def, pinned }
      context.live.draft = draft
      const params = { reference, pinTime: pinned.capture.capturedAt }
      patch(context, { composing: composeView(context, draft, params) })
    },
    liveCheck: liveChecker(context, request),
  }
}
