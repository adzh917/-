import './diagnostic.css'
import { createEventLog } from './event-log'

document.getElementById('app').innerHTML = `
  <main>
    <h1>Vite Module Diagnostic</h1>
    <p>This page is bundled by Vite and uses an ES module, but it does not import Vue or vue-router.</p>
    <p>Test URL: <code>/diagnostic-vite.html</code></p>
    <pre id="log"></pre>
  </main>
`

createEventLog(document.getElementById('log'))
