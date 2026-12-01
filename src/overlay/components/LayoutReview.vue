<!-- src/overlay/components/LayoutReview.vue -->
<template>
  <section v-if="supported || movement.length || batch || lostA || lostB" class="field-group">
    <button v-if="supported" type="button" class="key wide" @click="check()">
      {{ t('issue.checkLayout') }}
    </button>
    <button v-if="issue.intent.reproduction" type="button" class="link" @click="check(true)">
      {{ t('issue.reproduceCheck') }}
    </button>
    <div v-if="verdict" role="status">
      <strong>{{ t(verdictKey[verdict.status]) }}</strong>
      {{ verdictReason(verdict.reason, t) }}
      <p v-if="verdict.status === 'unable-to-verify'">{{ answeringView }}</p>
      <p>
        {{ verdict.property }}
        <span v-if="verdict.target !== undefined">
          A {{ px(verdict.target) }} px ({{ delta(verdict.targetDelta) }})
        </span>
        <span v-if="verdict.reference !== undefined">
          B {{ px(verdict.reference) }} px ({{ delta(verdict.referenceDelta) }})
        </span>
        <span v-if="verdict.expected !== undefined">= {{ px(verdict.expected) }} px</span>
      </p>
      <small>{{ t('issue.tolerance') }} {{ verdict.tolerance }} px</small>
    </div>
    <p v-for="entry in movement" :key="entry.label">
      {{ entry.label }}
      <template v-if="entry.delta">
        Δx {{ delta(entry.delta.x) }}, Δy {{ delta(entry.delta.y) }},
        Δw {{ delta(entry.delta.width) }}, Δh {{ delta(entry.delta.height) }}
      </template>
      <template v-else>{{ verdictReason('watched-' + entry.status, t) }}</template>
      <small v-if="entry.container && (entry.container.x || entry.container.y)">
        {{ t('issue.commonContainer') }} Δx {{ delta(entry.container.x) }}, Δy {{ delta(entry.container.y) }}
      </small>
    </p>
    <Relink v-if="lostA || edited" :issue="issue" side="a" @changed="check" />
    <Relink v-if="lostB || edited" :issue="issue" side="b" @changed="check" />
    <template v-if="batch">
      <p>{{ t('issue.attempt') }} {{ attempt }} <span v-if="accepted">{{ t('issue.accepted') }}</span></p>
      <p v-if="owner">{{ t('issue.claimedBy') }} {{ t(owner) }}</p>
      <button v-if="!accepted" class="key wide" type="button" :disabled="busy" @click="decide('accept')">
        {{ t('issue.accept') }}
      </button>
      <button v-if="accepted && supported" class="link" type="button" @click="keep">
        {{ t('issue.keepRule') }}
      </button>
      <input v-model="note" class="field" :placeholder="t('issue.reopenNote')" :maxlength="LIMITS.note">
      <button
        type="button" class="link"
        :disabled="busy || (!accepted && !answered)" @click="decide('reopen')"
      >
        {{ t('issue.reopen') }}
      </button>
      <details v-if="records.length" class="fold">
        <summary>{{ t('history.tab') }}</summary>
        <p v-for="record in records" :key="record.id">
          {{ t('issue.attempt') }} {{ record.attempt ?? 1 }} - {{ record.state ?? record.kind }}
          <span v-if="record.actor === 'human'">{{ record.text }}</span> {{ record.verdict?.status }}
        </p>
      </details>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { px } from '../../core/geometry'
import { createId } from '../../core/ids'
import { isId, LIMITS } from '../../core/limits'
import { type FollowUp, type Issue } from '../../core/model'
import { currentAttempt, issueState, linkedIssue } from '../../core/review'
import { measurable, type LayoutVerdict } from '../../core/verdict'
import { syncReview } from '../feed'
import Relink from './Relink.vue'
import { useRuntime } from '../runtime'

import { issueTitle, verdictReason, verdictKey } from '../labels'

const props = defineProps<{ issue: Issue }>()
const rt = useRuntime()
const { engine, sess, t } = rt
const batch = computed(() => sess.value.submitted.find(b => b.issues.some(i => i.id === props.issue.id)))
const records = computed(() => (sess.value.followUps[batch.value?.id ?? ''] ?? [])
  .filter(event => event.issueId === props.issue.id))
const attempt = computed(() => currentAttempt(records.value, props.issue.id))
const accepted = computed(() => issueState(records.value, props.issue.id) === 'accepted')
const answered = computed(() => records.value.some(event =>
  event.kind === 'result' && (event.attempt ?? 1) === attempt.value))
const lostA = ref(false)
const lostB = ref(false)
const edited = computed(() => props.issue.intent.locatorEdits?.length
  || records.value.some(event => event.locatorEdit))
const movement = ref<NonNullable<ReturnType<typeof engine.check>['movement']>>([])
const supported = computed(() => measurable(props.issue.intent.preset.id))
const note = ref('')
const error = ref('')
const busy = ref(false)
const verdict = ref<LayoutVerdict>()
const answeringView = ref('')
const owner = computed(() => {
  const kind = rt.ui.agentStatus?.owners?.[batch.value?.id ?? '']?.[props.issue.id]
  const names = { claude: 'history.agentClaude', codex: 'history.agentCodex', other: 'history.agentOther' }
  return kind && names[kind]
})
const delta = (value = 0) => `${value > 0 ? '+' : ''}${px(value)} px`
let revision = 0
async function check(reproduce = false) {
  const requested = ++revision
  const result = await engine.liveCheck(linkedIssue(props.issue, records.value), reproduce)
  if (requested !== revision) return
  lostA.value = result.status !== 'live' || !!result.found
  lostB.value = !!result.referenceStatus && result.referenceStatus !== 'live'
  const { viewport, screen } = result.conditions
  const size = `${viewport.width} x ${viewport.height}`
  answeringView.value = [result.location, screen, size].filter(Boolean).join(' · ')
  verdict.value = result.verdict
  movement.value = result.movement ?? []
  rt.ui.movement = movement.value.flatMap(entry => entry.after
    ? [{ before: entry.before, after: entry.after }] : [])

}

onBeforeUnmount(() => {
  revision++
  rt.ui.movement = []
})
onMounted(async () => {
  if (batch.value && sess.value.shared[batch.value.id]) await syncReview(rt, batch.value.id)
  await check()
})

function keep() {
  const issue = linkedIssue(props.issue, records.value)
  try { engine.rules.save(issue, issueTitle(issue, engine.registry, t)) }
  catch { error.value = t('export.storageFailed') }
}
async function decide(kind: 'accept' | 'reopen') {
  if (!batch.value || busy.value) return
  busy.value = true
  error.value = ''
  const numbered = attempt.value
  try {
    await check()
    if (numbered !== attempt.value) return
    const key = `${kind}_${props.issue.id}_${numbered}`
    const event: FollowUp = {
      id: isId(key) ? key : createId(kind), issueId: props.issue.id, batchId: batch.value.id,
      attempt: attempt.value, kind, actor: 'human', text: kind === 'reopen' ? note.value : '',
      createdAt: new Date().toISOString(), verdict: verdict.value,
    }
    if (sess.value.shared[event.batchId] && !await engine.bridge?.decisions(event)) {
      error.value = t('bridge.failed')
      await syncReview(rt, event.batchId)
      return
    }
    const saved = await engine.session.addFollowUp(event)
    if (saved.result === 'failed' || saved.result === 'invalid') error.value = t('export.storageFailed')
    else note.value = ''
  }
  finally {
    busy.value = false
  }
}
</script>
