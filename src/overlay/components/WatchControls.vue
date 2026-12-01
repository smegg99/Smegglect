<!-- src/overlay/components/WatchControls.vue -->
<template>
  <details v-if="choices.length" class="fold">
    <summary>{{ t('compose.watch') }}</summary>
    <div v-for="(element, index) in choices" :key="index">
      <label class="check">
        <input v-model="selected" type="checkbox" :value="index">
        {{ chip(element) }}
      </label>
      <label v-if="selected.includes(index)" class="check">
        <input v-model="protectedSizes" type="checkbox" :value="index">
        {{ t('compose.protectSize') }}
      </label>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { chipOf, describe } from '../../dom/describe'
import { rendered } from '../../dom/capture'
import type { CommitInput } from '../../dom/engine/types'
import { useRuntime } from '../runtime'

const emit = defineEmits<{ change: [NonNullable<CommitInput['watch']>] }>()
const { state, t } = useRuntime()
const selected = ref<number[]>([])
const protectedSizes = ref<number[]>([])
const chip = (element: Element) => chipOf(describe(element, []))
const choices = computed(() => {
  const current = state.value.inspect.selection
  if (current.kind !== 'dom') return []
  return Array.from(current.handle.parentElement?.children ?? [])
    .filter(el => el !== current.handle && rendered(el) && el.localName !== 'smegglect-root').slice(0, 8)
})
watch(choices, () => {
  selected.value = []
  protectedSizes.value = []
})
watch([selected, protectedSizes], () => emit('change', selected.value.flatMap(index => {
  const element = choices.value[index]
  return element
    ? [{ element, protect: protectedSizes.value.includes(index) ? ['width', 'height'] : [] }] : []
})))
</script>
