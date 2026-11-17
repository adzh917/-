<template>
  <main class="diagnostic-page">
    <section>
      <h1>Vue Event Log Diagnostic</h1>
      <p>This page logs focus and visibility events inside Vue.</p>
      <p>Test URL: <code>/diagnostic/vue-event-log</code></p>
      <button type="button" @click="clear">Clear log</button>
      <pre>{{ lines.join('\n') }}</pre>
    </section>
  </main>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const lines = ref([])
let count = 0

function log(message) {
  count += 1
  lines.value.push(`[${count}] ${new Date().toLocaleTimeString()} ${message}`)
}

function clear() {
  lines.value = []
  count = 0
  log('log cleared')
}

function onFocus() {
  log('window focus')
}

function onBlur() {
  log('window blur')
}

function onVisibility() {
  log(`visibility ${document.visibilityState}`)
}

onMounted(() => {
  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', onBlur)
  document.addEventListener('visibilitychange', onVisibility)
  log('mounted')
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', onFocus)
  window.removeEventListener('blur', onBlur)
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<style scoped>
.diagnostic-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #101214;
  color: #e8ecef;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

section {
  width: min(900px, calc(100vw - 32px));
  border: 1px solid #2f363d;
  border-radius: 8px;
  padding: 32px;
  background: #181c20;
}

pre {
  min-height: 240px;
  white-space: pre-wrap;
  border: 1px solid #2f363d;
  border-radius: 6px;
  padding: 16px;
  background: #0c0e10;
  color: #8bdcc8;
}

button {
  padding: 8px 12px;
  border: 1px solid #2f363d;
  border-radius: 6px;
  background: #20262b;
  color: #e8ecef;
  cursor: pointer;
}
</style>
