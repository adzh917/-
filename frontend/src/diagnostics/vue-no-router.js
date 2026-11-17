import { createApp } from 'vue'
import './diagnostic.css'
import { createEventLog } from './event-log'

const App = {
  template: `
    <main>
      <h1>Vue No Router Diagnostic</h1>
      <p>This page imports Vue and mounts a component, but it does not import vue-router or Pinia.</p>
      <p>Test URL: <code>/diagnostic-vue.html</code></p>
      <pre id="log"></pre>
    </main>
  `,
  mounted() {
    createEventLog(document.getElementById('log'))
  }
}

createApp(App).mount('#app')
