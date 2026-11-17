import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import './diagnostic.css'
import { createEventLog } from './event-log'

const Home = {
  template: `
    <main>
      <h1>Vue Router Diagnostic</h1>
      <p>This page imports Vue and vue-router, creates web history, and mounts one route.</p>
      <p>Test URL: <code>/diagnostic-router.html</code></p>
      <pre id="log"></pre>
    </main>
  `,
  mounted() {
    createEventLog(document.getElementById('log'))
  }
}

const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: '/diagnostic-router.html', component: Home }]
})

createApp({ template: '<RouterView />' }).use(router).mount('#app')
