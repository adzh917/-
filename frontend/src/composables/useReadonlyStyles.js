import { onBeforeUnmount, onMounted } from 'vue'
import readonlyCssUrl from '../styles/readonly.css?url'

let activeCount = 0

export function useReadonlyStyles() {
  onMounted(() => {
    activeCount += 1
    if (document.querySelector('link[data-readonly-style="true"]')) return
    const stylesheet = document.createElement('link')
    stylesheet.rel = 'stylesheet'
    stylesheet.href = readonlyCssUrl
    stylesheet.dataset.readonlyStyle = 'true'
    document.head.appendChild(stylesheet)
  })

  onBeforeUnmount(() => {
    activeCount = Math.max(0, activeCount - 1)
    if (activeCount > 0) return
    document.querySelector('link[data-readonly-style="true"]')?.remove()
  })
}
