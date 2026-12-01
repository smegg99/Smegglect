<!-- src/overlay/components/Readout.vue -->
<template>
  <Tree
    v-if="nodes.length"
    class="readout"
    name="measure"
    :label="t('inspector.measurements')"
    :nodes="nodes"
    @activate="inspect"
  />
  <section v-if="shown" class="field-group" role="status">
    <strong>{{ t('inspector.observed') }}</strong>
    <p>{{ shown.computed.join(', ') }}</p>
    <small>{{ t('inspector.contributors') }}</small>
    <p v-for="line in shown.declarations" :key="line">{{ line }}</p>
  </section>
</template>

<script setup lang="ts">
import type { MeasurementProperty, StyleTrace } from '../../core/model'
import { inspectStyle } from '../../dom/style-trace'
import { computed, ref, watch } from 'vue'
import { px } from '../../core/geometry'
import { family, hex, shorthand } from '../readout'
import { useRuntime } from '../runtime'
import Tree, { type TreeNode } from './Tree.vue'

const { geo, state, t } = useRuntime()
const shown = ref<StyleTrace | null>(null)
const traceable = new Set<MeasurementProperty>(['width', 'height', 'padding', 'gap'])
watch(() => state.value.inspect.selection, () => { shown.value = null })
function inspect(node: TreeNode) {
  const property = node.id.slice('measure:'.length) as MeasurementProperty
  const selected = state.value.inspect.selection
  if (selected.kind === 'dom' && traceable.has(property)) {
    shown.value = inspectStyle(selected.handle, property)
  }
}

const row = (id: string, meta: string, swatch?: string): TreeNode => ({
  id: `measure:${id}`,
  label: t(`inspector.readout.${id}`),
  meta,
  quiet: !traceable.has(id as MeasurementProperty),
  ...(swatch ? { swatch } : {}),
})

/** One folded branch: a row per value, the value at the end. A group's sizes are in its member list. */
const nodes = computed<TreeNode[]>(() => {
  const readout = geo.value.readout
  let children: TreeNode[] = []
  if (readout) {
    const size = Number.parseFloat(readout.font.size)
    const line = Number.parseFloat(readout.font.lineHeight)
    const fontSize = Number.isFinite(size) ? `${px(size)}px` : readout.font.size
    children = [
      { ...row('size', `${px(readout.width)} x ${px(readout.height)}`), open: false, children: [
        row('width', `${px(readout.width)} px`), row('height', `${px(readout.height)} px`),
      ] },
      row('gap', readout.gap ?? '-'),
      row('padding', shorthand(readout.box.padding)),
      row('margin', shorthand(readout.box.margin)),
      row('border', shorthand(readout.box.border)),
      row('font', `${fontSize} ${readout.font.weight}`),
      row('family', family(readout.font.family)),
      row('lineHeight', Number.isFinite(line) ? `${px(line)}px` : readout.font.lineHeight),
      row('color', hex(readout.color), readout.color),
      row('background', hex(readout.background), readout.background),
    ]
  }
  if (!children.length) return []
  return [{ id: 'measurements', label: t('inspector.measurements'), open: false, children }]
})
</script>
