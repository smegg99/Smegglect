<!-- fixtures/toolbar/Selector.vue -->
<template>
  <button type="button" :class="{ compact: density === 'compact' }" class="selector">
    <slot />
    <svg width="12" height="12" aria-hidden="true" viewBox="0 0 12 12"><path d="M1 3l5 6 5-6z" /></svg>
  </button>
</template>

<script setup lang="ts">
defineProps<{ density?: 'compact' }>()
</script>

<style>
.selector { width: 120px; height: 40px; }
.selector.compact { height: 32px; }
</style>
