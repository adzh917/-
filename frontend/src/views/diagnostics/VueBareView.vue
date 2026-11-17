<template>
  <main class="diagnostic-page">
    <section>
      <h1>Vue Bare Diagnostic</h1>
      <p>This page uses Vue Router only. It does not load admin styles, readonly styles, API data, timers, login logic, or app layouts.</p>
      <p>Test URL: <code>/diagnostic/vue-bare</code></p>
    </section>
  </main>
</template>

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
  width: min(760px, calc(100vw - 32px));
  border: 1px solid #2f363d;
  border-radius: 8px;
  padding: 32px;
  background: #181c20;
}

code {
  color: #8bdcc8;
}
</style>
