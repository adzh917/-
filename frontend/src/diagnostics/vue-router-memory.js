import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import './diagnostic.css'
import { createEventLog } from './event-log'

const Home = {
  template: `
    <main>
      <h1>Vue Memory Router Diagnostic</h1>
      <p>This page imports Vue and vue-router, but uses memory history instead of browser history.</p>
      <p>Test URL: <code>/diagnostic-router-memory.html</code></p>
      <pre id="log"></pre>
    </main>
  `,
  mounted() {
    createEventLog(document.getElementById('log'))
  }
}

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: Home }]
})

router.replace('/')

createApp({ template: '<RouterView />' }).use(router).mount('#app')
