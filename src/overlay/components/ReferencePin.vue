<!-- src/overlay/components/ReferencePin.vue -->
<template>
  <details class="fold" @toggle="refresh">
    <summary>{{ t('reference.pin') }}</summary>
    <button type="button" class="link" @click="save">{{ t('reference.pin') }}</button>
    <template v-if="pin">
      <p>{{ chipOf(pin.element) }} - {{ pin.capture.screen ?? pin.capture.location }}</p>
      <time :datetime="pin.capture.capturedAt" :title="new Date(pin.capture.capturedAt).toLocaleString()">
        {{ age }}
      </time>
      <select v-model="property" class="field" :aria-label="t('compose.type')">
        <option value="height">{{ t('preset.matchHeight') }} ({{ pin.evidence.bounds.height }} px)</option>
        <option value="width">{{ t('preset.matchWidth') }} ({{ pin.evidence.bounds.width }} px)</option>
        <option value="padding-top">
          {{ t('reference.padding') }} ({{ pin.evidence.properties['padding-top'] }})
        </option>
      </select>
      <button type="button" class="link" @click="engine.useReference('captured', property)">
        {{ t('reference.captured') }}
      </button>
      <button type="button" class="link" @click="engine.useReference('live', property)">
        {{ t('reference.live') }}
      </button>
      <button type="button" class="link" @click="clear">{{ t('reference.clear') }}</button>
    </template>
  </details>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { chipOf } from '../../dom/describe'
import { useRuntime } from '../runtime'

const { engine, settings, t } = useRuntime()
const pin = shallowRef(engine.pinnedReference())
const opened = ref(Date.now())
const age = computed(() => {
  const stamp = Date.parse(pin.value?.capture.capturedAt ?? '')
  const minutes = Math.max(0, Math.floor((opened.value - stamp) / 60000))
  if (!Number.isFinite(minutes)) return pin.value?.capture.capturedAt ?? ''
  const formatter = new Intl.RelativeTimeFormat(settings.locale, { numeric: 'auto' })
  if (minutes < 60) return formatter.format(-minutes, 'minute')
  if (minutes < 1440) return formatter.format(-Math.floor(minutes / 60), 'hour')
  return formatter.format(-Math.floor(minutes / 1440), 'day')
})
const property = ref<'width' | 'height' | 'padding-top'>('height')
function refresh() {
  opened.value = Date.now()
  pin.value = engine.pinnedReference()
}
async function save() { pin.value = await engine.pinReference() }
function clear() {
  engine.clearReference()
  refresh()
}
</script>
