<template>
  <main class="container">
    <header>
      <h1>Readonly CSS Diagnostic</h1>
      <div class="subtitle">LIBRARY TERMINAL</div>
    </header>
    <div class="intro-card intro-reveal">
      <p>This page loads readonly CSS and animations, but no API calls, login logic, router guards, or dynamic data.</p>
      <p>Test URL: <code>/diagnostic/vue-readonly-css</code></p>
    </div>
    <div class="tabs-grid">
      <a class="tab-card intro-reveal" href="/diagnostic/vue-readonly-css">测试</a>
    </div>
  </main>
</template>

<script setup>
import { useReadonlyStyles } from '../../composables/useReadonlyStyles'

useReadonlyStyles()
</script>
