// src/dom/layout-rules.ts
import { linkedIssue } from '../core/review'
import { createId } from '../core/ids'
import { isId } from '../core/limits'
import type { CaptureConditions, Issue, Rect } from '../core/model'
import { scrub } from '../core/redact'
import { isNum, isObj, isStr } from '../core/shape'
import { checkIssue as validateIssue, checkRect } from '../core/validate'
import { isLayoutVerdict, type LayoutVerdict } from '../core/verdict'
import type { Engine } from './engine/types'
import { createStore } from './store'
import { watchControls } from './movement'
import { resolve } from './resolve'
import { stableReading } from './stable-layout'
import { patch, type EngineContext } from './engine/context'

export interface ViewSize { width: number, height: number }
export type Expectation = 'original' | 'align' | 'stack'
export interface RuleResult {
  location?: string
  screen?: string
  bounds?: { a: Rect, b?: Rect }
  viewport: ViewSize
  checkedAt: string
  reproduction: string
  verdict: LayoutVerdict
}
export interface RuleView extends ViewSize {
  expectation: Expectation
  baseline?: Issue
  result?: RuleResult
  failureId?: string
  sent?: boolean
}
export interface LayoutRule {
  version: 1
  id: string
  name: string
  enabled: boolean
  issue: Issue
  views: RuleView[]
}

const sizeOf = (doc: Document) => ({
  width: doc.documentElement.clientWidth, height: doc.documentElement.clientHeight,
})
const sameSize = (a: ViewSize, b: ViewSize) => a.width === b.width && a.height === b.height
const validSize = (value: unknown): value is ViewSize => isObj(value) && [value.width, value.height]
  .every(size => isNum(size) && Number.isInteger(size) && size > 0 && size <= 20000)

function validResult(value: unknown): value is RuleResult {
  return isObj(value) && validSize(value.viewport) && isStr(value.checkedAt, 64)
    && (value.location === undefined || isStr(value.location, 2048))
    && (value.screen === undefined || isStr(value.screen, 80))
    && (value.bounds === undefined || (isObj(value.bounds) && !checkRect(value.bounds.a, 'A').length
      && (value.bounds.b === undefined || !checkRect(value.bounds.b, 'B').length)))
    && isStr(value.reproduction, 64) && isLayoutVerdict(value.verdict)
}

function validView(view: unknown): boolean {
  if (!isObj(view) || !validSize(view)) return false
  return ['original', 'align', 'stack'].includes(String(view.expectation))
    && (view.baseline === undefined || !validateIssue(view.baseline, 'baseline').length)
    && (view.result === undefined || validResult(view.result))
    && (view.failureId === undefined || isId(view.failureId))
      && (view.sent === undefined || typeof view.sent === 'boolean')
}

function validRule(value: unknown): value is LayoutRule {
  return isObj(value) && value.version === 1 && isId(value.id) && isStr(value.name, 120)
    && typeof value.enabled === 'boolean' && !validateIssue(value.issue, 'rule').length
    && Array.isArray(value.views) && value.views.length > 0 && value.views.length <= 8
      && value.views.every(validView)
}

function ruleStorage(context: EngineContext, prefix: string) {
  const { win, scope } = context
  const store = createStore<LayoutRule[]>([], context.onError)
  const current = (id: string) => store.get().find(rule => rule.id === id)

  function refresh() {
    const rules: LayoutRule[] = []
    try {
      for (const key of Object.keys(win.localStorage).filter(key => key.startsWith(prefix))) {
        try {
          const value: unknown = JSON.parse(win.localStorage.getItem(key) ?? 'null')
          if (validRule(value) && key === prefix + value.id) rules.push(value)
        }
        catch { /* One invalid record does not hide unrelated saved rules. */ }
      }
    }
    catch { return }
    store.set(rules)
  }
  function put(rule: LayoutRule) {
    if (!validRule(rule)) throw new Error('invalid layout rule')
    win.localStorage.setItem(prefix + rule.id, JSON.stringify(scrub(rule)))
    refresh()
  }
  function mutate(id: string, edit: (rule: LayoutRule) => void) {
    refresh()
    const rule = current(id)
    if (!rule) return
    edit(rule)
    put(rule)
  }
  refresh()
  scope.listen<StorageEvent>(win, 'storage', event => {
    if (!event.key || event.key.startsWith(prefix)) refresh()
  })
  function remove(id: string) {
    win.localStorage.removeItem(prefix + id)
    refresh()
  }
  return { store, current, refresh, put, mutate, remove }
}

type RuleStorage = ReturnType<typeof ruleStorage>

function ruleWindows(
  context: EngineContext, check: Engine['liveCheck'], prefix: string, storage: RuleStorage,
) {
  const { win } = context
  const { current, refresh } = storage
  const channel = win.BroadcastChannel ? new win.BroadcastChannel(prefix) : null
  const pending = new Map<string, (result: RuleResult) => void>()
  const view = () => sizeOf(context.doc)
  context.scope.add(() => channel?.close())
  async function local(rule: LayoutRule, variant: RuleView): Promise<RuleResult> {
    const reading = await stableReading(context, check, rule.issue, variant)
    return { ...reading, checkedAt: new Date().toISOString(), viewport: view() }
  }
  channel?.addEventListener('message', async ({ data }) => {
    if (!isObj(data) || !isId(data.request)) return
    if (data.kind === 'answer' && validResult(data.result)) return pending.get(data.request)?.(data.result)
    if (data.kind !== 'run' || !isId(data.rule) || !validSize(data.viewport)) return
    if (!sameSize(view(), data.viewport)) return
    refresh()
    const rule = current(data.rule)
    const variant = rule?.views.find(candidate => sameSize(candidate, view()))
    if (!rule?.enabled || !variant || context.live.destroyed) return
    const result = await local(rule, variant)
    if (!context.live.destroyed) channel?.postMessage({ kind: 'answer', request: data.request, result })
  })
  function remote(id: string, variant: RuleView): Promise<RuleResult | null> {
    if (!channel) return Promise.resolve(null)
    const request = createId('run')
    return new Promise(done => {
      let unavailable: RuleResult | null = null
      const timeout = setTimeout(() => { pending.delete(request); done(unavailable) }, 6000)
      pending.set(request, result => {
        if (!sameSize(variant, result.viewport)) return
        if (result.verdict.status === 'unable-to-verify') {
          unavailable = result
          return
        }
        clearTimeout(timeout)
        pending.delete(request)
        done(result)
      })
      const viewport = { width: variant.width, height: variant.height }
      channel.postMessage({ kind: 'run', request, rule: id, viewport })
    })
  }
  return { local, remote, view }
}

function ruleRunner(
  context: EngineContext, storage: RuleStorage, windows: ReturnType<typeof ruleWindows>,
) {
  const { current, mutate } = storage
  const { view, local, remote } = windows
  return async function run(id: string, localOnly = false) {
    const rule = current(id)
    if (!rule?.enabled) return
    await Promise.all(rule.views.map(async variant => {
      const here = sameSize(view(), variant)
      if (!here && localOnly) return
      let result = here ? await local(rule, variant) : await remote(id, variant)
      if (here && !localOnly && result?.verdict.reason === 'target-elsewhere') {
        result = await remote(id, variant) ?? result
      }
      if (context.live.destroyed) return
      mutate(id, latest => {
        const target = latest.views.find(candidate => sameSize(candidate, variant))
        if (!target || !latest.enabled || target.expectation !== variant.expectation) return
        target.result = result ?? undefined
        if (result?.verdict.status === 'fail') target.failureId ??= createId('reg')
        if (result?.verdict.status === 'pass') {
          delete target.failureId
          delete target.sent
        }
      })
    }))
  }
}

async function captureBaseline(
  context: EngineContext, storage: RuleStorage, check: Engine['liveCheck'], id: string,
) {
  const { current, mutate } = storage
  const { win } = context
  const view = () => sizeOf(context.doc)
  const rule = current(id)
  const variant = rule?.views.find(candidate => sameSize(candidate, view()))
  if (!rule || !variant) return false
  const issue = structuredClone(linkedIssue(variant.baseline ?? rule.issue))
  issue.evidence.capture.viewport = view()
  const sample = await check(issue, true)
  if (!sample.now || !sample.sameConditions || sample.found || (issue.operands.b && !sample.now.b)
    || (sample.reproduction && sample.reproduction !== 'ready')) return false
  if (issue.evidence.watched?.length) {
    const controls = []
    for (const [index, control] of issue.evidence.watched.entries()) {
      if (!sample.movement?.[index]?.after) return false
      const hit = resolve(context.doc, control.element, context.attributes)
      if (hit.status !== 'resolved') return false
      controls.push({ element: hit.element, protect: control.protect })
    }
    issue.evidence.watched = watchControls(controls, context.attributes)
  }
  Object.assign(issue.evidence.a, sample.now.a)
  if (issue.evidence.b && sample.now.b) Object.assign(issue.evidence.b, sample.now.b)
  Object.assign(issue.evidence.capture, sample.conditions, { capturedAt: new Date().toISOString(),
    scroll: { x: win.scrollX, y: win.scrollY } } satisfies Partial<CaptureConditions>)
  mutate(id, latest => {
    const target = latest.views.find(candidate => sameSize(candidate, variant))
    if (target) target.baseline = issue
  })
  return true
}

/** Intentional per-project rules share the same live checker as a human or agent request. */
export function layoutRules(context: EngineContext, check: Engine['liveCheck']) {
  const prefix = `smegglect:rule:${context.options.project.id}:`
  const storage = ruleStorage(context, prefix)
  const { put, mutate, store } = storage
  const windows = ruleWindows(context, check, prefix, storage)
  const run = ruleRunner(context, storage, windows)
  let timer: ReturnType<typeof setTimeout> | undefined
  context.scope.add(() => clearTimeout(timer))
  return {
    store, run, view: windows.view, mutate, remove: storage.remove,
    baseline: (id: string) => captureBaseline(context, storage, check, id),
    beforeUpdate() {
      patch(context, { hotRevision: (context.store.get().hotRevision ?? 0) + 1 })
    },
    hot() {
      clearTimeout(timer)
      timer = setTimeout(() => {
        for (const rule of store.get()) if (rule.enabled) void run(rule.id, true).catch(context.onError)
      }, 180)
    },
    save(issue: Issue, name: string) {
      if (store.get().some(rule => rule.issue.id === issue.id)) return
      const id = createId('rule')
      put({ version: 1, id, issue, name: name.slice(0, 120), enabled: true,
        views: [{ ...issue.evidence.capture.viewport, expectation: 'original', baseline: issue }] })
    },
    addView(id: string, size: ViewSize, expectation: Expectation) {
      if (!validSize(size)) return
      mutate(id, rule => {
        const existing = rule.views.find(candidate => sameSize(candidate, size))
        if (existing?.expectation === expectation) return
        const variant: RuleView = { ...size, expectation }
        if (existing) rule.views.splice(rule.views.indexOf(existing), 1, variant)
        else if (rule.views.length < 8) rule.views.push(variant)
      })
    },
  }
}
