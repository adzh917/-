import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import './diagnostic.css'
import { createEventLog } from './event-log'

const Home = {
  template: `
    <main>
      <h1>Vue Hash Router Diagnostic</h1>
      <p>This page imports Vue and vue-router, but uses hash history instead of HTML5 history.</p>
      <p>Test URL: <code>/diagnostic-router-hash.html</code></p>
      <pre id="log"></pre>
    </main>
  `,
  mounted() {
    createEventLog(document.getElementById('log'))
  }
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [{ path: '/', component: Home }]
})

createApp({ template: '<RouterView />' }).use(router).mount('#app')
