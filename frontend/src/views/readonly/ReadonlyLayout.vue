<template>
  <div class="readonly-app">
    <DataGroupSelector mode="readonly" @changed="handleDataGroupChanged" />
    <RouterView :key="viewKey" />
    <ReadonlyCursor />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataGroupSelector from '../../components/DataGroupSelector.vue'
import ReadonlyCursor from '../../components/ReadonlyCursor.vue'
import { useReadonlyStyles } from '../../composables/useReadonlyStyles'

const route = useRoute()
const router = useRouter()
const viewKey = ref(0)

useReadonlyStyles()

function handleDataGroupChanged() {
  viewKey.value += 1
  if (route.name !== 'readonly-home') {
    router.push({ name: 'readonly-home' })
  }
}
</script>
