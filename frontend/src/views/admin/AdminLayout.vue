<template>
  <AppHeader :title="store.siteTitle" :nav="store.nav">
    <template #actions>
      <div class="header-tools">
        <DataGroupSelector mode="admin" allow-create @changed="handleDataGroupChanged" />
        <RouterView name="headerActions" />
      </div>
    </template>
  </AppHeader>
  <main class="main-content" :class="{ wide: route.name === 'admin-section', 'wide-text': route.name === 'admin-content' || route.name === 'admin-intro' }">
    <RouterView :key="viewKey" />
  </main>
  <AppDialog />
  <ToastHost />
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '../../components/AppHeader.vue'
import AppDialog from '../../components/AppDialog.vue'
import DataGroupSelector from '../../components/DataGroupSelector.vue'
import ToastHost from '../../components/ToastHost.vue'
import { useKnowledgeStore } from '../../stores/knowledge'
import '../../styles/admin.css'
import '../../styles/admin-pages.css'

const store = useKnowledgeStore()
const route = useRoute()
const router = useRouter()
const viewKey = ref(0)

onMounted(() => {
  store.loadShellData()
})

async function handleDataGroupChanged() {
  await store.loadShellData()
  viewKey.value += 1
  if (route.name !== 'admin-home') {
    router.push({ name: 'admin-home' })
  }
}
</script>
