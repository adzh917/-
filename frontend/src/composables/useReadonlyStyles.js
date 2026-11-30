import { ref } from 'vue'

export const readonlyStylesReady = ref(true)

export function useReadonlyStyles() {
  return { readonlyStylesReady }
}
