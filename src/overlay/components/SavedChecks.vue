<!-- src/overlay/components/SavedChecks.vue -->
<template>
  <details v-if="rules.length" class="fold">
    <summary>{{ t('issue.rules') }} ({{ rules.length }})</summary>
    <section v-for="rule in rules" :key="rule.id" class="field-group">
      <label class="check">
        <input type="checkbox" :checked="rule.enabled" @change="enable(rule)">
        <input class="field" :value="rule.name" maxlength="120" @change="rename(rule, $event)">
      </label>
      <div v-for="view in rule.views" :key="view.width + 'x' + view.height">
        <strong>{{ view.width }} x {{ view.height }}</strong>
        {{ t(view.expectation === 'align' ? 'preset.align' : 'issue.' + view.expectation) }}
        <p :data-verdict="view.result?.verdict.status" :data-reason="view.result?.verdict.reason">
          {{ t(verdictKey[view.result?.verdict.status ?? 'unable-to-verify']) }}
          {{ view.result ? verdictReason(view.result.verdict.reason, t) : t('issue.restoreView') }}
        </p>
        <template v-if="matches(view) && view.result?.verdict.status === 'unable-to-verify'">
          <Relink :rule-id="rule.id" :issue="view.baseline ?? rule.issue" side="a" @changed="run(rule.id)" />
          <Relink :rule-id="rule.id" :issue="view.baseline ?? rule.issue" side="b" @changed="run(rule.id)" />
        </template>
        <details v-if="view.result">
          <summary>{{ t('drawer.evidence') }}</summary>
          <pre class="evidence">{{ view.result }}</pre>
        </details>
        <button v-if="matches(view)" class="link" type="button" @click="baseline(rule.id)">
          {{ t('issue.rebaseline') }}
        </button>
        <button
          v-if="view.result?.verdict.status === 'fail' && !view.sent"
          type="button" class="link" @click="report(rule, view)"
        >
          {{ t('issue.reportFailure') }}
        </button>
      </div>
      <div>
        <input
          v-model.number="width" type="number" min="1" max="20000"
          :aria-label="t('issue.viewportWidth')"
        >
        x <input
          v-model.number="height" type="number" min="1" max="20000"
          :aria-label="t('issue.viewportHeight')"
        >
        <select v-model="expectation">
          <option value="original">{{ t('issue.original') }}</option>
          <option value="align">{{ t('preset.align') }}</option>
          <option value="stack">{{ t('issue.stack') }}</option>
        </select>
        <button type="button" class="link" @click="add(rule.id)">{{ t('issue.addSize') }}</button>
      </div>
      <button class="key wide" type="button" :disabled="!rule.enabled || busy" @click="run(rule.id)">
        {{ t('issue.checkLayout') }}
      </button>
      <button type="button" class="link" @click="engine.rules.remove(rule.id)">
        {{ t('drawer.delete') }}
      </button>
    </section>
    <p v-if="error" role="alert">{{ error }}</p>
  </details>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue'
import type { Expectation, LayoutRule, RuleView, ViewSize } from '../../dom/layout-rules'
import { verdictKey, verdictReason } from '../labels'
import { shareBatch } from '../exporting'
import Relink from './Relink.vue'
import { useRuntime } from '../runtime'

const rt = useRuntime()
const { engine, t, ui } = rt
const manager = engine.rules
const rules = shallowRef(manager.store.get())
onBeforeUnmount(manager.store.subscribe(value => { rules.value = value }))
const width = ref(390)
const height = ref(844)
const expectation = ref<Expectation>('original')
const error = ref('')
const busy = ref(false)
const matches = (view: ViewSize) => view.width === ui.viewport.width && view.height === ui.viewport.height
const enable = (rule: LayoutRule) => manager.mutate(rule.id, latest => { latest.enabled = !rule.enabled })
const rename = (rule: LayoutRule, event: Event) => {
  const name = (event.target as HTMLInputElement).value.trim()
  if (name) manager.mutate(rule.id, latest => { latest.name = name })
}
const add = (id: string) =>
  manager.addView(id, { width: width.value, height: height.value }, expectation.value)
async function baseline(id: string) {
  error.value = await manager.baseline(id) ? '' : t('issue.restoreView')
}
async function run(id: string) {
  busy.value = true
  try { await manager.run(id) }
  catch { error.value = t('export.storageFailed') }
  finally { busy.value = false }
}
async function report(rule: LayoutRule, view: RuleView) {
  if (!view.failureId || !view.result) return
  const issue = structuredClone(view.baseline ?? rule.issue)
  issue.id = view.failureId
  issue.createdAt = view.result.checkedAt
  issue.evidence.capture.viewport = view.result.viewport
  issue.intent.regression = { ruleId: rule.id, issueId: rule.issue.id,
    expected: view.expectation, verdict: view.result.verdict }
  const result = await engine.session.submitRegression(issue)
  if (!result.ok) { error.value = t('export.storageFailed'); return }
  if (engine.bridge) {
    await shareBatch(rt, result.batch.id)
    if (!engine.session.store.get().shared[result.batch.id]) return
  }
  manager.mutate(rule.id, latest => {
    const target = latest.views.find(size => size.failureId === view.failureId)
    if (target) target.sent = true
  })
}
</script>
