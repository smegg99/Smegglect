<!-- fixtures/toolbar/Fields.vue -->
<template>
  <fieldset>
    <legend>Library controls</legend>
    <VBtn id="compact-field" density="compact">Compact</VBtn>
    <slot />
    <Teleport to="body">
      <VBtn v-for="name in ['first', 'second']" :id="name" :key="name">{{ name }}</VBtn>
    </Teleport>
  </fieldset>
</template>

<script setup lang="ts">
import { VBtn } from 'vuetify/components/VBtn'
</script>
