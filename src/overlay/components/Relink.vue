<!-- src/overlay/components/Relink.vue -->
<template>
  <details v-if="original && oldElement" class="fold" @toggle="toggle">
    <summary>{{ t('issue.relink') }} {{ side.toUpperCase() }}</summary>
    <select v-if="original.kind === 'group'" v-model.number="member" :aria-label="t('issue.groupMember')">
      <option v-for="(item, i) in original.members" :key="i" :value="i">
        {{ i + 1 }}. {{ chipOf(item) }}
      </option>
    </select>
    <p>{{ chipOf(oldElement) }} ({{ oldElement.path.join(' > ') }})</p>
    <button type="button" class="link" @click="pick">{{ t('dock.pick') }}</button>
    <button
      v-for="(el, index) in candidates"
      :key="index"
      class="link" type="button"
      @click="propose(el)"
    >
      {{ name(el) }}
    </button>
    <template v-if="replacement">
      <p>{{ name(replacement) }} ({{ descriptor?.path.join(' > ') }})</p>
      <button class="key wide" type="button" @click="confirm(false)">{{ t('issue.confirmLink') }}</button>
      <button v-if="linked" class="link" type="button" @click="confirm(true)">
        {{ t('issue.rebaseline') }}
      </button>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </details>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { createId } from '../../core/ids'
import type { FollowUp, Issue } from '../../core/model'
import { currentAttempt, linkedIssue } from '../../core/review'
import { rectOf } from '../../dom/capture'
import { chipOf } from '../../dom/describe'
import { useRuntime } from '../runtime'

const props = defineProps<{ issue: Issue, side: 'a' | 'b', ruleId?: string }>()
const emit = defineEmits<{ changed: [] }>()
const { engine, state, sess, ui, t } = useRuntime()
const batch = computed(() => sess.value.submitted.find(b => b.issues.some(i => i.id === props.issue.id)))
const history = computed(() => sess.value.followUps[batch.value?.id ?? ''] ?? [])
const original = computed(() =>
  linkedIssue(props.issue, props.ruleId ? [] : history.value).operands[props.side])
const member = ref(0)
const oldElement = computed(() => original.value?.kind === 'group'
  ? original.value.members[member.value] : original.value?.element)
const candidates = shallowRef<Element[]>([])
const replacement = shallowRef<Element | null>(null)
const descriptor = computed(() => replacement.value
  && engine.describeReplacement(replacement.value, props.side, false).element)
const linked = computed(() => JSON.stringify(oldElement.value)
  === JSON.stringify(descriptor.value))
const selecting = ref(false)
const error = ref('')
const name = (el: Element) => chipOf(engine.describeReplacement(el, props.side, false).element)
function outline(elements: Element[]) {
  ui.movement = elements.map(el => ({ before: rectOf(el), after: rectOf(el) }))
}
function toggle(event: Event) {
  if ((event.target as HTMLDetailsElement).open && oldElement.value) {
    candidates.value = engine.candidates(oldElement.value)
    outline(candidates.value)
  }
  else outline([])
}
watch(member, () => {
  replacement.value = null
  candidates.value = oldElement.value ? engine.candidates(oldElement.value) : []
  outline(candidates.value)
})
function propose(el: Element) {
  replacement.value = el
  outline([el])
}
function pick() {
  ui.pickingReplacement = true
  selecting.value = true
  engine.togglePick()
}
watch(() => state.value.inspect.selection, selection => {
  if (selecting.value && selection.kind === 'dom') propose(selection.handle)
  selecting.value = false
  ui.pickingReplacement = false
}, { flush: 'post' })
watch(() => state.value.inspect.mode.kind, mode => {
  if (!selecting.value || mode === 'pick') return
  selecting.value = false
  ui.pickingReplacement = false
}, { flush: 'post' })
async function confirm(baseline: boolean) {
  const el = replacement.value
  if (!el?.isConnected) return
  const edit = engine.describeReplacement(el, props.side, baseline)
  if (original.value?.kind === 'group') edit.member = member.value
  error.value = ''
  if (baseline && !engine.check(props.issue).sameConditions) {
    error.value = t('issue.restoreView')
    return
  }
  if (props.ruleId) {
    engine.rules.mutate(props.ruleId, rule => {
      const update = (issue: Issue) => {
        const edits = issue.intent.locatorEdits ?? []
        issue.intent.locatorEdits = [...edits, edit]
      }
      // Each viewport retains its own measurement baseline.
      if (!baseline) update(rule.issue)
      for (const view of rule.views) {
        if (view.baseline && (!baseline
          || view.width === ui.viewport.width && view.height === ui.viewport.height)) {
          update(view.baseline)
        }
      }
    })
  }
  else if (!batch.value) {
    engine.editIssue(props.issue.id, { locatorEdits: [...props.issue.intent.locatorEdits ?? [], edit] })
  }
  else {
    const event: FollowUp = { kind: 'relink', actor: 'human', id: createId('link'), batchId: batch.value.id,
      issueId: props.issue.id, text: '', locatorEdit: edit,
        attempt: currentAttempt(history.value, props.issue.id),
      createdAt: edit.at }
    if (sess.value.shared[event.batchId] && !await engine.bridge?.decisions(event)) {
      error.value = t('bridge.failed')
      return
    }
    await engine.session.addFollowUp(event)
  }
  emit('changed')
}
onBeforeUnmount(() => {
  ui.pickingReplacement = false
  outline([])
})
</script>
