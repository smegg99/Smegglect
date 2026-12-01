<!-- src/overlay/components/ResizeHandle.vue -->
<template>
  <button
    v-if="box && (single || gap)"
    class="resize-handle"
    :style="position"
    type="button"
    :title="t('compose.resize')"
    :aria-label="t('compose.resize')"
    @keydown="key"
    @pointerdown.prevent="down"
    @pointermove="move"
    @pointerup="release"
    @lostpointercapture="cancel"
    @pointercancel="cancel"
  />
  <div v-if="gesture && box" class="size-ghost" :style="ghost">
    {{ px(value) }} px {{ snap ? t('compose.snapped') : '' }}
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { horizontalGuide, px, verticalGuide } from '../../core/geometry'
import { useRuntime } from '../runtime'

const { engine, state, geo, doc, t } = useRuntime()
const box = computed(() => geo.value.a)
const single = computed(() => state.value.selected?.kind === 'dom')
const gap = computed(() => state.value.space?.name === 'gap')
const gesture = shallowRef<ReturnType<typeof engine.prepareResize>>(null)
const value = ref(0)
const snap = shallowRef<Element>()
let captured: Element | undefined
let pointer: number | undefined
let origin = 0
let frame = 0
let remove: (() => void) | undefined
const gapLine = computed(() => {
  const [first, second] = geo.value.members
  return gap.value && first && second ? horizontalGuide(first, second) ?? verticalGuide(first, second) : null
})
const position = computed(() => {
  const bounds = box.value
  if (!bounds) return {}
  const line = gapLine.value
  if (line) return { left: `${(line.x1 + line.x2) / 2}px`, top: `${(line.y1 + line.y2) / 2}px`,
    cursor: line.y1 === line.y2 ? 'ew-resize' : 'ns-resize' }
  return { left: `${bounds.x + bounds.width / 2}px`, top: `${bounds.y + bounds.height}px` }
})
const ghost = computed(() => {
  const bounds = box.value
  if (!bounds) return {}
  const horizontal = gesture.value?.axis === 'horizontal'
  const line = gapLine.value
  if (line) return { left: `${line.x1}px`, top: `${line.y1}px`,
    width: `${horizontal ? value.value : 4}px`, height: `${horizontal ? 4 : value.value}px` }
  return { left: `${bounds.x}px`, top: `${bounds.y}px`,
    width: `${horizontal ? value.value : bounds.width}px`,
    height: `${horizontal ? bounds.height : value.value}px` }
})
function cancel() {
  win?.cancelAnimationFrame(frame)
  gesture.value = null
  snap.value = undefined
  if (pointer !== undefined && captured?.hasPointerCapture(pointer)) captured.releasePointerCapture(pointer)
  captured = undefined
  pointer = undefined
  remove?.()
  remove = undefined
}
function begin() {
  cancel()
  gesture.value = engine.prepareResize()
  if (!gesture.value) return
  value.value = gesture.value.start
  remove = engine.pushLayer(cancel)
  const initial = win?.location.href
  function followView() {
    if (!gesture.value || win?.location.href !== initial) return cancel()
    if (win) frame = win.requestAnimationFrame(followView)
  }
  if (win) frame = win.requestAnimationFrame(followView)
}
function down(event: PointerEvent) {
  if (event.button !== 0) return
  begin()
  if (!gesture.value) return
  pointer = event.pointerId
  origin = gesture.value.axis === 'horizontal' ? event.clientX : event.clientY
  captured = event.currentTarget as Element
  captured.setPointerCapture(pointer)
}
function adjust(wanted: number) {
  const active = gesture.value
  if (!active) return
  const near = active.references.filter(entry => Math.abs(entry.size - wanted) <= 2)
  const match = near.length === 1 ? near[0] : undefined
  value.value = match?.size ?? Math.max(0, wanted)
  snap.value = match?.element
}
function move(event: PointerEvent) {
  const active = gesture.value
  if (pointer !== event.pointerId || !active) return
  const coordinate = active.axis === 'horizontal' ? event.clientX : event.clientY
  adjust(active.start + coordinate - origin)
}
function finish() {
  gesture.value?.finish(value.value, snap.value)
  cancel()
}
function release(event: PointerEvent) {
  if (pointer === event.pointerId) finish()
}
function key(event: KeyboardEvent) {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) return
  event.preventDefault()
  if (!gesture.value) begin()
  if (event.key === 'Enter') return finish()
  const step = ['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1
  snap.value = undefined
  value.value = Math.max(0, value.value + step)
  const matches = gesture.value?.references.filter(entry => entry.size === value.value)
  if (matches?.length === 1) snap.value = matches[0]?.element
}
watch(() => state.value.inspect.selection, cancel)
watch(() => state.value.hotRevision, cancel)
const win = doc.defaultView
win?.addEventListener('pagehide', cancel)
win?.addEventListener('popstate', cancel)
win?.addEventListener('hashchange', cancel)
onBeforeUnmount(() => {
  cancel()
  win?.removeEventListener('pagehide', cancel)
  win?.removeEventListener('popstate', cancel)
  win?.removeEventListener('hashchange', cancel)
})
</script>
