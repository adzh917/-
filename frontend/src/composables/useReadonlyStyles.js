import { onBeforeUnmount, ref } from 'vue'
import readonlyCssUrl from '../styles/readonly.css?url'

let activeCount = 0
let removeTimer = 0
export const readonlyStylesReady = ref(false)

function ensureReadonlyStyles() {
  if (typeof document === 'undefined') return
  if (removeTimer) {
    window.clearTimeout(removeTimer)
    removeTimer = 0
  }
  const existing = document.querySelector('link[data-readonly-style="true"]')
  if (existing) {
    readonlyStylesReady.value = existing.dataset.loaded === 'true'
    if (!readonlyStylesReady.value) {
      existing.addEventListener('load', () => {
        existing.dataset.loaded = 'true'
        readonlyStylesReady.value = true
      }, { once: true })
      existing.addEventListener('error', () => {
        readonlyStylesReady.value = true
      }, { once: true })
    }
    return
  }
  readonlyStylesReady.value = false
  const stylesheet = document.createElement('link')
  stylesheet.rel = 'stylesheet'
  stylesheet.href = readonlyCssUrl
  stylesheet.dataset.readonlyStyle = 'true'
  stylesheet.addEventListener('load', () => {
    stylesheet.dataset.loaded = 'true'
    readonlyStylesReady.value = true
  }, { once: true })
  stylesheet.addEventListener('error', () => {
    readonlyStylesReady.value = true
  }, { once: true })
  document.head.appendChild(stylesheet)
}

export function useReadonlyStyles() {
  activeCount += 1
  ensureReadonlyStyles()

  onBeforeUnmount(() => {
    activeCount = Math.max(0, activeCount - 1)
    if (activeCount > 0) return
    removeTimer = window.setTimeout(() => {
      if (activeCount > 0) return
      document.querySelector('link[data-readonly-style="true"]')?.remove()
      readonlyStylesReady.value = false
      removeTimer = 0
    }, 80)
  })

  return {
    readonlyStylesReady
  }
}
