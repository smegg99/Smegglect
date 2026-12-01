<!-- fixtures/toolbar/App.vue -->
<template>
  <Fields v-if="fields">
    <VBtn id="regular-field">Regular</VBtn>
  </Fields>
  <section aria-label="Tuner toolbar" class="toolbar">
    <Selector id="input" density="compact">Input</Selector>
    <Selector id="output">Output</Selector>
    <button type="button">Monitor</button>
  </section>
  <button id="settings-pl" type="button" @click="settings?.showModal()">Ustawienia wejścia</button>
  <dialog ref="settings">
    <p>Ustawienia wejścia</p>
    <button id="dialog-input" type="button">Wejście</button>
    <button id="dialog-output" type="button">Wyjście</button>
    <button type="button" @click="settings?.close()">Zamknij</button>
  </dialog>
</template>

<script setup lang="ts">
import Fields from './Fields.vue'
import { VBtn } from 'vuetify/components/VBtn'
const fields = location.pathname === '/fields'
import { ref } from 'vue'
const settings = ref<HTMLDialogElement | null>(null)
import Selector from './Selector.vue'
</script>

<style>
dialog { margin: 3rem auto 0 2rem; }
body { font: 16px system-ui, sans-serif; }
.toolbar { display: flex; align-items: center; gap: 12px; padding: 24px; }
@media (max-width: 500px) { .toolbar { flex-direction: column; } }
</style>
