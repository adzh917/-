import { computed, onMounted, ref } from 'vue'
import { readonlyStylesReady } from './useReadonlyStyles'

export function useReadonlyLoadGate(loading, options = {}) {
  const minimumElapsed = ref(false)
  const minimumDuration = options.minimumDuration ?? 520

  onMounted(() => {
    window.setTimeout(() => {
      minimumElapsed.value = true
    }, minimumDuration)
  })

  const ready = computed(() => readonlyStylesReady.value && !loading.value && minimumElapsed.value)
  const showLoader = computed(() => !ready.value)

  return {
    ready,
    showLoader,
    readonlyStylesReady
  }
}
